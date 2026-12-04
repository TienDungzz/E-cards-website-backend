import { randomUUID } from 'node:crypto';
import { openPayload } from './payload.mjs';

async function terminal(client, job, intent, status) {
  await client.query(`UPDATE public.email_delivery_intents SET status=$2,payload_ciphertext=NULL,lease_until=NULL,updated_at=clock_timestamp()
    WHERE id=$1`, [intent.id, status]);
  await client.query("UPDATE public.outbox_jobs SET status='failed',locked_until=NULL,updated_at=clock_timestamp() WHERE id=$1", [job.id]);
}

async function claimDelivery(database, id) {
  return database.transaction(async client => {
    const { rows } = await client.query('SELECT *,available_at<=clock_timestamp() AS available FROM public.outbox_jobs WHERE id=$1 FOR UPDATE', [id]);
    const job = rows[0];
    if (!job || job.type !== 'email.send' || !job.available || ['completed', 'failed'].includes(job.status)) return;
    const result = await client.query(`SELECT i.*,i.expires_at<=clock_timestamp() AS expired,
      i.lease_until>clock_timestamp() AS sending_leased,t.used_at,u.status AS user_status
      FROM public.email_delivery_intents i JOIN public.auth_tokens t ON t.id=i.auth_token_id
      JOIN public.users u ON u.id=i.user_id WHERE i.id=$1 FOR UPDATE OF i`, [job.aggregate_id]);
    const intent = result.rows[0];
    if (!intent) throw new Error('Email intent missing.');
    if (intent.status === 'sending' && intent.sending_leased && !intent.expired && !intent.used_at) return;
    if (intent.expired || intent.used_at || intent.user_status !== 'active' || intent.status === 'expired') {
      await terminal(client, job, intent, 'expired');
      return;
    }
    if (intent.status === 'sending') { await terminal(client, job, intent, 'unknown'); return; }
    if (intent.status !== 'pending') return;
    if (job.attempts >= 5) { await terminal(client, job, intent, 'rejected'); return; }
    const attemptId = randomUUID();
    await client.query(`UPDATE public.email_delivery_intents SET status='sending',attempt_id=$2,
      lease_until=clock_timestamp()+interval '60 seconds',updated_at=clock_timestamp() WHERE id=$1`, [intent.id, attemptId]);
    await client.query(`UPDATE public.outbox_jobs SET status='running',attempts=attempts+1,
      locked_until=clock_timestamp()+interval '60 seconds' WHERE id=$1`, [id]);
    return { ...intent, attemptId, jobId: id };
  });
}

async function finishDelivery(database, intent, result) {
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

export async function deliverEmail(database, id, settings, gateway) {
  const intent = await claimDelivery(database, id);
  if (!intent) return;
  let result;
  try {
    if (!['verify_email', 'reset_password'].includes(intent.purpose)) throw new Error('Invalid email purpose.');
    const payload = openPayload(intent.payload_ciphertext, settings.payloadKey, `email:${intent.id}:${intent.user_id}:${intent.purpose}`);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(payload.token) || typeof payload.to !== 'string') throw new Error('Invalid payload.');
    const reset = intent.purpose === 'reset_password';
    const link = `${settings.actionOrigin}/auth/${reset ? 'reset-password' : 'verify-email'}#token=${payload.token}`;
    result = await gateway.send({ id: intent.id, to: payload.to, subject: reset ? 'Reset your E-cards password' : 'Verify your E-cards email',
      text: `This link expires 30 minutes after the request: ${link}` });
    if (!['accepted', 'rejected', 'unknown', 'retry'].includes(result?.status)) result = { status: 'unknown' };
  } catch { result = { status: 'unknown' }; }
  await finishDelivery(database, intent, result);
}

export async function expireEmailPayloads(database) {
  await database.query(`UPDATE public.email_delivery_intents SET payload_ciphertext=NULL,status='expired',lease_until=NULL,updated_at=clock_timestamp()
    WHERE expires_at<=clock_timestamp() AND payload_ciphertext IS NOT NULL`);
}
