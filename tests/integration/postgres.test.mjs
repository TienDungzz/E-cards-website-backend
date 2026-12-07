import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { loadConfig } from '../../dist/config/index.js';
import { createDatabase } from '../../dist/infrastructure/database.js';
import { migrate, readMigrations } from '../../dist/infrastructure/migrations.js';
import { enqueueOutbox, processOutbox } from '../../dist/infrastructure/outbox.js';
import { createQueue, createWorker, dispatchOutbox } from '../../dist/infrastructure/queue.js';
import { createRedis } from '../../dist/infrastructure/redis.js';
import { buildApp } from '../../dist/app.js';

export async function fixture(t) {
  const config = loadConfig({ ...process.env, APP_ENV: 'test', REDIS_URL: process.env.REDIS_TEST_URL,
    REDIS_CA_CERT_PATH: process.env.REDIS_TEST_CA_CERT_PATH });
  const url = new URL(config.databaseUrl);
  assert.equal(process.env.INTEGRATION_DOCKER_LOCAL, '1');
  assert.equal(url.hostname, 'postgres');
  assert.equal(url.pathname, '/ecards_local');
  const name = `ecards_test_${randomUUID().replaceAll('-', '')}`;
  assert.match(name, /^ecards_test_[a-f0-9]{32}$/);
  const admin = createDatabase(config);
  await admin.query(`CREATE DATABASE "${name}"`);
  url.pathname = `/${name}`;
  const isolated = { ...config, databaseUrl: url.toString(), queuePrefix: name };
  const database = createDatabase(isolated);
  t.after(async () => {
    await database.close();
    try { await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); } finally { await admin.close(); }
  });
  return { config: isolated, database };
}

async function migrationChecks(database) {
  const files = readMigrations(new URL('../../migrations', import.meta.url));
  const counts = await Promise.all([migrate(database, files), migrate(database, files)]);
  assert.equal(counts.reduce((a, b) => a + b), files.length);
  assert.equal(await migrate(database, files), 0);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.occasions')).rows[0].n, 4);
  const broken = { name: '999_broken.sql', checksum: 'test-broken', sql: 'CREATE TABLE public.rollback_marker (id int); SELECT missing_column;' };
  await assert.rejects(migrate(database, [...files, broken]), { code: '42703' });
  assert.equal((await database.query("SELECT to_regclass('public.rollback_marker') AS name")).rows[0].name, null);
  await assert.rejects(migrate(database, [{ ...files[0], checksum: 'changed' }]));
}

async function transactionChecks(database, config) {
  assert.equal((await database.query('SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')).rows[0].ssl, true);
  await database.query('CREATE TABLE public.probe_effects (id uuid PRIMARY KEY)');
  const id = randomUUID();
  await assert.rejects(database.transaction(async client => {
    await client.query('INSERT INTO public.probe_effects VALUES ($1)', [id]);
    throw new Error('intentional rollback');
  }));
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.probe_effects')).rows[0].n, 0);
  const limited = createDatabase({ ...config, databaseTimeoutMs: 2000, databaseTransactionTimeoutMs: 150,
    databaseIdleTransactionTimeoutMs: 2000 });
  try {
    await assert.rejects(limited.transaction(client => client.query('SELECT pg_sleep(1)')));
    assert.equal((await limited.query('SELECT 1 AS n')).rows[0].n, 1);
  } finally { await limited.close(); }
}

async function waitForCompleted(database, id) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const { rows } = await database.query('SELECT status, attempts FROM public.outbox_jobs WHERE id=$1', [id]);
    if (rows[0].status === 'completed') return rows[0];
    await delay(50);
  }
  throw new Error('Worker did not complete within deadline.');
}

async function workerChecks(database, config) {
  const producer = createQueue(config);
  let consumer;
  const handlers = { 'integration.probe': (client, payload) => client.query('INSERT INTO public.probe_effects VALUES ($1)', [payload.id]) };
  const effectId = randomUUID();
  try {
    const jobId = await database.transaction(client => enqueueOutbox(client, {
      type: 'integration.probe', aggregateId: effectId, deduplicationKey: effectId, payload: { id: effectId }
    }));
    await dispatchOutbox(database, producer.queue, handlers);
    await (await producer.queue.getJob(jobId)).remove();
    await database.query('UPDATE public.outbox_jobs SET locked_until=NULL WHERE id=$1', [jobId]);
    await dispatchOutbox(database, producer.queue, handlers);
    consumer = createWorker(config, database, handlers);
    assert.equal((await waitForCompleted(database, jobId)).attempts, 1);
    await Promise.all(Array.from({ length: 5 }, () => processOutbox(database, jobId, handlers)));
    assert.equal((await database.query('SELECT count(*)::int AS n FROM public.probe_effects WHERE id=$1', [effectId])).rows[0].n, 1);
  } finally {
    if (consumer) await consumer.close();
    try { await producer.queue.obliterate({ force: true }); } finally { await producer.close(); }
  }
}

async function readinessChecks(config) {
  const cache = createRedis(config);
  await cache.connect();
  const app = buildApp({ config, redis: cache, logger: false });
  try {
    assert.equal((await app.inject('/ready')).statusCode, 200);
    const catalog = await app.inject('/api/v1/occasions');
    assert.equal(catalog.statusCode, 200);
    assert.equal(catalog.json().data.length, 4);
    assert.equal((await app.inject('/api/v1/card-styles')).json().data.length, 4);
    assert.equal((await app.inject('/api/v1/occasions?is_active=false')).statusCode, 400);
    await app.inject('/api/v1/occasions');
    cache.disconnect();
    assert.equal((await app.inject('/ready')).statusCode, 503);
    assert.equal((await app.inject('/health')).statusCode, 200);
  } finally { await app.close(); }
  const url = new URL(config.databaseUrl);
  url.port = '1';
  const unavailable = buildApp({ config: { ...config, databaseUrl: url.toString(), databaseTimeoutMs: 200 }, logger: false });
  try {
    const result = await unavailable.inject('/ready');
    assert.equal(result.statusCode, 503);
    assert.ok(!result.body.includes(config.databaseUrl));
  } finally { await unavailable.close(); }
}

test('isolated PostgreSQL migrations, transactions, durable worker and dependency failures', { timeout: 45000 }, async t => {
  const { config, database } = await fixture(t);
  await t.test('concurrent migrations, replay, drift and atomic rollback', () => migrationChecks(database));
  await t.test('verified TLS, transaction rollback and server transaction timeout', () => transactionChecks(database, config));
  await t.test('lost queue job recovers from durable outbox and completion stays idempotent', () => workerChecks(database, config));
  await t.test('readiness fails closed while liveness stays available', () => readinessChecks(config));
});
