import type { QueryClient, OutboxInput, Database, OutboxRow, OutboxHandlers } from '../types.js';
import { randomUUID } from 'node:crypto';

export async function enqueueOutbox(client: QueryClient, { type, aggregateId, deduplicationKey, payload = {} }: OutboxInput) {
  const result = await client.query<{ id: string }>(`INSERT INTO public.outbox_jobs
    (id, type, aggregate_id, deduplication_key, safe_payload) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (deduplication_key) DO NOTHING RETURNING id`, [randomUUID(), type, aggregateId, deduplicationKey, payload]);
  if (result.rows[0]) return result.rows[0].id;
  const previous = await client.query<{ id: string }>(`SELECT id FROM public.outbox_jobs
    WHERE deduplication_key=$1 AND type=$2 AND aggregate_id=$3 AND safe_payload=$4::jsonb`, [deduplicationKey, type, aggregateId, payload]);
  if (!previous.rows[0]) throw new Error('Outbox idempotency key conflicts with another payload.');
  return previous.rows[0].id;
}

export async function pendingJobs(database: Database, supportedTypes: readonly string[]) {
  return database.transaction(async client => {
    const result = await client.query<{ id: string }>(`SELECT id FROM public.outbox_jobs WHERE type = ANY($1::text[])
      AND status IN ('pending', 'running') AND available_at <= clock_timestamp()
      AND (locked_until IS NULL OR locked_until < clock_timestamp())
      ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 10`, [supportedTypes]);
    if (result.rows.length) await client.query(`UPDATE public.outbox_jobs
      SET locked_until=clock_timestamp()+interval '30 seconds', updated_at=clock_timestamp()
      WHERE id=ANY($1::uuid[])`, [result.rows.map(row => row.id)]);
    return result.rows;
  });
}

export async function processOutbox(database: Database, id: string, handlers: OutboxHandlers) {
  try { return await database.transaction(async client => {
    const { rows } = await client.query<OutboxRow>('SELECT * FROM public.outbox_jobs WHERE id=$1 FOR UPDATE', [id]);
    const job = rows[0];
    if (!job) throw new Error('Outbox job not found.');
    if (job.status === 'completed') return { status: 'completed' };
    if (job.status === 'failed') throw Object.assign(new Error('Outbox job exhausted retries.'), { code: 'OUTBOX_FAILED' });
    const handler = handlers[job.type];
    if (!handler) throw new Error('Outbox job type is not implemented.');
    await client.query('UPDATE public.outbox_jobs SET status=\'running\', attempts=attempts+1 WHERE id=$1', [id]);
    await handler(client, job.safe_payload);
    await client.query(`UPDATE public.outbox_jobs SET status='completed', locked_until=NULL,
      updated_at=clock_timestamp() WHERE id=$1`, [id]);
    return { status: 'completed' };
  }); } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'OUTBOX_FAILED')) await database.query(`UPDATE public.outbox_jobs SET attempts=attempts+1,
      status=CASE WHEN attempts+1>=5 THEN 'failed' ELSE 'pending' END, locked_until=NULL,
      available_at=clock_timestamp()+interval '5 seconds', updated_at=clock_timestamp()
      WHERE id=$1 AND status!='completed'`, [id]);
    throw error;
  }
}
