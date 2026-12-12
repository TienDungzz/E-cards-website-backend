import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../dist/app.js';
import { loadConfig } from '../dist/config/index.js';
import { memoryRateStore, redisRateStore } from '../dist/middlewares/rate-limit.js';
import { migrate, readMigrations } from '../dist/infrastructure/migrations.js';
import { enqueueOutbox, processOutbox } from '../dist/infrastructure/outbox.js';
import { dispatchOutbox } from '../dist/infrastructure/queue.js';

test('local rate fallback expires and refuses new identities at capacity', async () => {
  let now = 0;
  const store = memoryRateStore({ maxKeys: 1, clock: () => now });
  assert.equal((await store.consume('a', 1, 1000)).allowed, true);
  assert.equal((await store.consume('a', 1, 1000)).allowed, false);
  await assert.rejects(store.consume('b', 1, 1000));
  now = 1001;
  assert.equal((await store.consume('b', 1, 1000)).allowed, true);
});

test('limiter emits 429 and Retry-After without exposing identity', async t => {
  const store = memoryRateStore();
  const observed = [];
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    rateStore: { consume: (key, limit, ms) => { observed.push(key); return store.consume(key, limit, ms); } } });
  t.after(() => app.close());
  app.get('/limited', async () => ({ data: 'ok' }));
  const results = await Promise.all(Array.from({ length: 61 }, () => app.inject('/limited')));
  assert.equal(results.filter(result => result.statusCode === 200).length, 60);
  assert.equal(results[60].statusCode, 429);
  assert.ok(Number(results[60].headers['retry-after']) >= 1);
  assert.ok(observed.every(key => !key.includes('127.0.0.1')));
});

test('store outage rejects writes but permits a bounded read fallback', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false });
  t.after(() => app.close());
  app.get('/limited', async () => ({ data: 'ok' }));
  app.post('/write', async () => ({ data: 'never reached' }));
  assert.equal((await app.inject({ method: 'POST', url: '/write', payload: {} })).statusCode, 503);
  for (let i = 0; i < 10; i++) assert.equal((await app.inject('/limited')).statusCode, 200);
  assert.equal((await app.inject('/limited')).statusCode, 429);
});

test('readiness includes Redis and does not trust forwarded IP headers', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    database: { check: async () => {}, close: async () => {} },
    redis: { status: 'reconnecting', disconnect() {} } });
  t.after(() => app.close());
  app.get('/limited', async () => ({ data: 'ok' }));
  assert.equal((await app.inject('/ready')).statusCode, 503);
  for (let i = 0; i < 9; i++) await app.inject({ url: '/limited', headers: { 'x-forwarded-for': `1.2.3.${i}` } });
  assert.equal((await app.inject({ url: '/limited', headers: { 'x-forwarded-for': '9.8.7.6' } })).statusCode, 429);
});

test('Redis calls use a single Lua operation and reject offline connections', async () => {
  let count = 0;
  const store = redisRateStore({ status: 'ready', eval: async () => { count++; return [0, 10, 500]; } });
  assert.deepEqual(await store.consume('key', 10, 1000), { allowed: false, retryAfter: 1 });
  assert.equal(count, 1);
  await assert.rejects(redisRateStore({ status: 'reconnecting' }).consume('key', 1, 1));
  for (const invalid of [null, 'invalid', [1], [1, 1, 'bad'], [1, 1, Infinity]]) {
    const broken = redisRateStore({ status: 'ready', eval: async () => invalid });
    await assert.rejects(broken.consume('key', 1, 1000), /Invalid Redis limiter response/);
  }
});

test('Redis configuration rejects plaintext remote URLs and short secrets', () => {
  assert.throws(() => loadConfig({ REDIS_URL: 'redis://remote.example' }));
  assert.throws(() => loadConfig({ RATE_LIMIT_KEY_SECRET: 'short' }));
  assert.equal(loadConfig({ REDIS_URL: 'redis://127.0.0.1:6379' }).workerConcurrency, 2);
});

test('migration runner detects drift before applying new SQL', async () => {
  const files = readMigrations(new URL('../migrations', import.meta.url));
  assert.ok(files.some(file => file.name === '002_registration_email.sql'));
  const queries = [];
  const database = { transaction: callback => callback({ query: async sql => {
    queries.push(sql);
    return { rows: sql.startsWith('SELECT name') ? [{ name: files[0].name, checksum: 'tampered' }] : [] };
  } }) };
  await assert.rejects(migrate(database, files), /missing or modified/);
  assert.ok(!queries.includes(files[0].sql));
});

test('migration runner skips applied SQL and records a new checksum', async () => {
  const queries = [];
  const database = { transaction: callback => callback({ query: async (sql, values) => {
    queries.push({ sql, values }); return { rows: [] };
  } }) };
  assert.equal(await migrate(database, [{ name: '001_a.sql', checksum: 'abc', sql: 'CREATE SOMETHING' }]), 1);
  assert.equal(queries[0].sql.includes('pg_advisory_xact_lock'), true);
  assert.deepEqual(queries.at(-1).values, ['001_a.sql', 'abc']);
});

test('completed outbox jobs never run business handlers a second time', async () => {
  let executions = 0;
  const database = { transaction: callback => callback({ query: async () => ({ rows: [{ status: 'completed', type: 'probe' }] }) }) };
  await processOutbox(database, 'id', { probe: async () => { executions++; } });
  assert.equal(executions, 0);
});

test('outbox idempotency refuses a conflicting payload', async () => {
  const client = { query: async () => ({ rows: [] }) };
  await assert.rejects(enqueueOutbox(client, { type: 'probe', aggregateId: 'id', deduplicationKey: 'key' }), /conflicts/);
});

test('dispatcher enqueues durable IDs without claiming completion', async () => {
  const queries = [];
  const database = { transaction: callback => callback({ query: async sql => {
    queries.push(sql); return { rows: sql.startsWith('SELECT') ? [{ id: 'id' }] : [] };
  } }), query: async sql => { queries.push(sql); } };
  const added = [];
  await dispatchOutbox(database, { getJob: async () => undefined, add: async (...args) => { added.push(args); } });
  assert.equal(added[0][2].jobId, 'id');
  assert.ok(queries.every(sql => !sql.includes("status='completed'")));
});

test('outbox failures keep a durable retry counter without committing completion', async () => {
  const updates = [];
  const database = {
    transaction: callback => callback({ query: async () => ({ rows: [{ type: 'probe', status: 'pending', safe_payload: {} }] }) }),
    query: async (sql, values) => { updates.push({ sql, values }); }
  };
  await assert.rejects(processOutbox(database, 'id', { probe: async () => { throw new Error('provider secret'); } }));
  assert.equal(updates.length, 1);
  assert.ok(updates[0].sql.includes('attempts=attempts+1'));
  assert.ok(updates[0].sql.includes("THEN 'failed'"));
  assert.ok(!updates[0].sql.includes('provider secret'));
});
