import { loadConfig } from './config/index.js';
import { createDatabase } from './infrastructure/database.js';
import { createQueue, createWorker, dispatchOutbox } from './infrastructure/queue.js';

let database: ReturnType<typeof createDatabase> | undefined;
let producer: ReturnType<typeof createQueue> | undefined;
let consumer: ReturnType<typeof createWorker> | undefined;
let stopped = false;
let pending: Promise<void> | undefined;
let timer: NodeJS.Timeout | undefined;
try {
  const config = loadConfig();
  if (!config.redisUrl || !config.databaseUrl) throw new Error('Worker dependencies are required.');
  database = createDatabase(config);
  await database.check();
  producer = createQueue(config);
  consumer = createWorker(config, database);
  const activeDatabase = database;
  const activeQueue = producer.queue;
  const tick = async () => {
    try { await dispatchOutbox(activeDatabase, activeQueue); } catch {
      process.stderr.write('Outbox dispatch failed; retrying on next poll.\n');
    }
    if (!stopped) timer = setTimeout(() => { pending = tick(); }, 1000);
  };
  pending = tick();
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, shutdown);
} catch {
  process.stderr.write('Worker startup failed; verify dependencies and migrations.\n');
  process.exitCode = 1;
  await shutdown();
}

async function shutdown() {
  stopped = true;
  clearTimeout(timer);
  const deadline = setTimeout(() => process.exit(1), 30000);
  deadline.unref();
  try {
    await pending;
    if (consumer) await consumer.close();
    if (producer) await producer.close();
  } catch { process.exitCode = 1; } finally {
    if (database) await database.close();
    clearTimeout(deadline);
  }
}
