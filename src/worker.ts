import { loadConfig } from './config/index.js';
import { createDatabase } from './infrastructure/database.js';
import { createQueue, createWorker, dispatchOutbox, foundationHandlers } from './infrastructure/queue.js';
import { createEmailGateway } from './gateways/email.js';
import { deliverEmail, expireEmailPayloads } from './services/email.js';

let database: ReturnType<typeof createDatabase> | undefined;
let producer: ReturnType<typeof createQueue> | undefined;
let consumer: ReturnType<typeof createWorker> | undefined;
let stopped = false;
let pending: Promise<void> | undefined;
let timer: NodeJS.Timeout | undefined;
let closing: Promise<void> | undefined;
try {
  const config = loadConfig();
  if (!config.redisUrl || !config.databaseUrl) throw new Error('Worker dependencies are required.');
  database = createDatabase(config);
  await database.check();
  producer = createQueue(config);
  const gateway = createEmailGateway(config.email);
  const activeDatabase = database;
  const activeQueue = producer.queue;
  const external = gateway ? { 'email.send': (id: string) => deliverEmail(activeDatabase, id, config.email, gateway) } : {};
  const supported = { ...foundationHandlers, ...external };
  consumer = createWorker(config, database, foundationHandlers, external);
  const tick = async () => {
    try {
      await expireEmailPayloads(activeDatabase);
      await dispatchOutbox(activeDatabase, activeQueue, supported);
    } catch {
      process.stderr.write('Outbox dispatch failed; retrying on next poll.\n');
    }
    if (!stopped) timer = setTimeout(() => { pending = tick(); }, 1000);
  };
  pending = tick();
  // Keep handlers registered: a repeated signal must not trigger Node's default immediate exit.
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { void requestShutdown(); });
} catch {
  process.stderr.write('Worker startup failed; verify dependencies and migrations.\n');
  process.exitCode = 1;
  await requestShutdown();
}

function requestShutdown() {
  closing ??= shutdown();
  return closing;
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
