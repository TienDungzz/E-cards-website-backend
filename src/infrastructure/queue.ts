import type { AppConfig, Database, QueuePort, OutboxHandlers } from '../types.js';
import { Queue, Worker, UnrecoverableError } from 'bullmq';
import { createRedis } from './redis.js';
import { pendingJobs, processOutbox } from './outbox.js';

export const foundationHandlers: OutboxHandlers = {
  async 'system.probe'(client, payload) {
    if (Object.keys(payload).length) throw new Error('Probe payload must be empty.');
    await client.query('SELECT 1');
  }
};

export function createQueue(config: AppConfig) {
  const connection = createRedis(config);
  if (!connection) throw new Error('Redis is required for queue operations.');
  const queue = new Queue('outbox', { connection, prefix: config.queuePrefix,
    defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 1000, jitter: 0.5 },
      removeOnComplete: { age: 86400, count: 1000 }, removeOnFail: { age: 604800, count: 1000 } } });
  queue.on('error', () => {});
  return { queue, close: async () => { try { await queue.close(); } finally { connection.disconnect(); } } };
}

export async function dispatchOutbox(database: Database, queue: QueuePort, handlers: Readonly<Record<string, unknown>> = foundationHandlers) {
  const jobs = await pendingJobs(database, Object.keys(handlers));
  for (const job of jobs) {
    const existing = await queue.getJob(job.id);
    if (existing) {
      const state = await existing.getState();
      if (state === 'failed') {
        await database.query("UPDATE public.outbox_jobs SET status='failed', locked_until=NULL WHERE id=$1 AND status!='completed'", [job.id]);
        continue;
      }
      if (state === 'completed') await existing.remove();
    }
    await queue.add('outbox', { id: job.id }, { jobId: job.id });
    await database.query(`UPDATE public.outbox_jobs SET dispatched_at=COALESCE(dispatched_at,clock_timestamp()),
      last_enqueued_at=clock_timestamp() WHERE id=$1`, [job.id]);
  }
}

export function createWorker(config: AppConfig, database: Database, handlers: OutboxHandlers = foundationHandlers, externalHandlers: Readonly<Record<string, (id: string) => Promise<unknown>>> = {}) {
  const connection = createRedis(config, { worker: true });
  if (!connection) throw new Error('Redis is required for workers.');
  const worker = new Worker<unknown>('outbox', async job => {
    if (job.name !== 'outbox' || !isOutboxData(job.data)) {
      throw new UnrecoverableError('Invalid outbox job.');
    }
    try {
      if (Object.keys(externalHandlers).length) {
        const { rows } = await database.query<{ type: string }>('SELECT type FROM public.outbox_jobs WHERE id=$1', [job.data.id]);
        const handler = rows[0] ? externalHandlers[rows[0].type] : undefined;
        if (handler) return await handler(job.data.id);
      }
      return await processOutbox(database, job.data.id, handlers);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'OUTBOX_FAILED') throw new UnrecoverableError('Outbox retry limit reached.');
      throw new Error('Outbox processing failed.');
    }
  }, { connection, prefix: config.queuePrefix, concurrency: config.workerConcurrency });
  worker.on('error', () => {});
  return { worker, close: async () => { try { await worker.close(); } finally { connection.disconnect(); } } };
}

function isOutboxData(value: unknown): value is { id: string } {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
    && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id);
}
