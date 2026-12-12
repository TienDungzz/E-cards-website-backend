import type { Database, QueryClient } from '../types.js';
import type { EmailJob, EmailIntent, ClaimedIntent, DeliveryResult } from '../types/email.js';
import { randomUUID } from 'node:crypto';

async function terminal(client: QueryClient, job: EmailJob, intent: EmailIntent, status: string) {
  await client.query(`UPDATE public.email_delivery_intents SET status=$2,payload_ciphertext=NULL,lease_until=NULL,updated_at=clock_timestamp()
    WHERE id=$1`, [intent.id, status]);
  await client.query("UPDATE public.outbox_jobs SET status='failed',locked_until=NULL,updated_at=clock_timestamp() WHERE id=$1", [job.id]);
}

export async function claimDelivery(database: Database, id: string): Promise<ClaimedIntent | undefined> {
  return database.transaction(async client => {
    const { rows } = await client.query<EmailJob>('SELECT *,available_at<=clock_timestamp() AS available FROM public.outbox_jobs WHERE id=$1 FOR UPDATE', [id]);
    const job = rows[0];
    if (!job || job.type !== 'email.send' || !job.available || ['completed', 'failed'].includes(job.status)) return;
    const result = await client.query<EmailIntent>(`SELECT i.*,i.expires_at<=clock_timestamp() AS expired,
      i.lease_until>clock_timestamp() AS sending_leased,t.used_at,u.status AS user_status
      FROM public.email_delivery_intents i LEFT JOIN public.auth_tokens t ON t.id=i.auth_token_id
      JOIN public.users u ON u.id=i.user_id WHERE i.id=$1 FOR UPDATE OF i`, [job.aggregate_id]);
    const intent = result.rows[0];
    if (!intent) throw new Error('Email intent missing.');
    if (intent.status === 'sending' && intent.sending_leased && !intent.expired && !intent.used_at) return;
    const authAction = ['verify_email', 'reset_password'].includes(intent.purpose);
    if (intent.expired || intent.used_at || (authAction && intent.user_status !== 'active') || intent.status === 'expired') {
      await terminal(client, job, intent, 'expired');
      return;
    }
    if (intent.status === 'sending') { await terminal(client, job, intent, 'unknown'); return; }
    if (intent.status !== 'pending') {
      // Intent already finalized: reconcile the outbox status so the dispatcher does not re-enqueue it forever.
      await client.query(`UPDATE public.outbox_jobs SET status=$2,locked_until=NULL,updated_at=clock_timestamp()
        WHERE id=$1`, [job.id, intent.status === 'accepted' ? 'completed' : 'failed']);
      return;
    }
    if (job.attempts >= 5) { await terminal(client, job, intent, 'rejected'); return; }
    const attemptId = randomUUID();
    await client.query(`UPDATE public.email_delivery_intents SET status='sending',attempt_id=$2,
      lease_until=clock_timestamp()+interval '60 seconds',updated_at=clock_timestamp() WHERE id=$1`, [intent.id, attemptId]);
    await client.query(`UPDATE public.outbox_jobs SET status='running',attempts=attempts+1,
      locked_until=clock_timestamp()+interval '60 seconds' WHERE id=$1`, [id]);
    return { ...intent, attemptId, jobId: id };
  });
}

export async function finishDelivery(database: Database, intent: ClaimedIntent, result: DeliveryResult) {
  await database.transaction(async client => {
    await client.query('SELECT id FROM public.outbox_jobs WHERE id=$1 FOR UPDATE', [intent.jobId]);
    const retry = result.status === 'retry';
    const updated = await client.query(`UPDATE public.email_delivery_intents SET status=$3,lease_until=NULL,
      payload_ciphertext=CASE WHEN $3='pending' THEN payload_ciphertext ELSE NULL END,provider_message_id=$4,updated_at=clock_timestamp()
      WHERE id=$1 AND attempt_id=$2 AND status='sending' RETURNING id`,
    [intent.id, intent.attemptId, retry ? 'pending' : result.status, result.providerMessageId || null]);
    const status = !updated.rows.length || result.status === 'accepted' ? 'completed' : retry ? 'pending' : 'failed';
    await client.query(`UPDATE public.outbox_jobs SET status=$2,locked_until=NULL,updated_at=clock_timestamp(),
      available_at=clock_timestamp()+make_interval(secs => $3::int) WHERE id=$1`,
    [intent.jobId, status, retry ? Math.max(5, Math.min(300, result.retryAfter || 30)) : 0]);
  });
}

export async function expireEmailPayloads(database: Database) {
  await database.query(`UPDATE public.email_delivery_intents SET payload_ciphertext=NULL,status='expired',lease_until=NULL,updated_at=clock_timestamp()
    WHERE expires_at<=clock_timestamp() AND payload_ciphertext IS NOT NULL`);
}
