import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../dist/app.js';
import { loadConfig } from '../dist/config/index.js';
import { createDatabase, databaseOptions } from '../dist/infrastructure/database.js';

test('configuration rejects unsafe values without echoing secrets', () => {
  for (const env of [{ PORT: '-1' }, { PORT: '1.5' }, { PORT: '1e3' }, { PORT: '0x10' }, { PORT: ' 3000' }, { PORT: '3000.0' }, { APP_ENV: 'invalid' }, { APP_ENV: 'production' }]) {
    assert.throws(() => loadConfig(env));
  }
  assert.throws(() => loadConfig({ DATABASE_URL: 'secret-value' }), error => !error.message.includes('secret-value'));
  assert.equal(loadConfig({}).port, 3000);
});

test('PostgreSQL URI cannot overwrite the server TLS policy', () => {
  const config = loadConfig({ DATABASE_URL: 'postgresql://user:password@db.example/test?sslmode=require' });
  const options = databaseOptions(config);
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(new URL(options.connectionString).searchParams.has('sslmode'), false);
  assert.throws(() => databaseOptions({ ...config, databaseUrl: 'postgresql://db.example/test?sslmode=disable' }));
  assert.throws(() => databaseOptions({ ...config, databaseUrl: 'postgresql://db.example/test?sslrootcert=untrusted' }));
  assert.throws(() => databaseOptions({ ...config, databaseUrl: 'postgresql://db.example/test?ssl=false' }));
});

test('liveness and readiness distinguish a running server from a working DB', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false });
  t.after(() => app.close());
  assert.deepEqual((await app.inject('/health')).json(), { status: 'ok' });
  assert.equal((await app.inject('/ready')).statusCode, 503);
  const missing = await app.inject({ url: '/api/v1/cards', headers: { 'x-request-id': 'untrusted' } });
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error.request_id, missing.headers['x-request-id']);
  assert.notEqual(missing.headers['x-request-id'], 'untrusted');
  assert.equal(missing.headers['cache-control'], 'no-store');
});

test('readiness and error responses never expose dependency messages', async t => {
  let closed = false;
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    database: { check: async () => { throw new Error('postgresql://secret@internal'); }, close: async () => { closed = true; } } });
  t.after(() => app.close());
  app.get('/failure', async () => { throw new Error('private-value'); });
  const readiness = await app.inject('/ready');
  assert.equal(readiness.statusCode, 503);
  assert.ok(!readiness.body.includes('secret'));
  const failure = await app.inject('/failure');
  assert.equal(failure.statusCode, 500);
  assert.ok(!failure.body.includes('private-value'));
  await app.close();
  assert.equal(closed, true);
});

test('strict validation rejects unknown fields and preserves body size limits', async t => {
  const app = buildApp({ config: { ...loadConfig({ APP_ENV: 'test' }), bodyLimit: 80 }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  app.post('/validate', { schema: { body: { type: 'object', properties: { name: { type: 'string' } }, additionalProperties: false } } }, async () => ({ data: 'ok' }));
  assert.equal((await app.inject({ method: 'POST', url: '/validate', payload: { name: 'ok', role: 'admin' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/validate', payload: { name: 'x'.repeat(100) } })).statusCode, 413);
});

test('a healthy dependency passes readiness and is closed with the app', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    redis: { status: 'ready', ping: async () => 'PONG', disconnect: () => {} },
    database: { check: async () => {}, close: async () => {} } });
  t.after(() => app.close());
  assert.equal((await app.inject('/ready')).statusCode, 200);
});

test('transactions use one client and roll back failures before release', async () => {
  const operations = [];
  let releasedWith;
  const client = { query: async text => { operations.push(text); }, release: error => { releasedWith = error; } };
  class Pool {
    on() {}
    async connect() { return client; }
  }
  const config = loadConfig({ DATABASE_URL: 'postgresql://user:password@db.example/test' });
  const database = createDatabase(config, Pool);
  const result = await database.transaction(async connection => { await connection.query('BUSINESS'); return 42; });
  assert.equal(result, 42);
  assert.deepEqual(operations, ['BEGIN', 'BUSINESS', 'COMMIT']);
  operations.length = 0;
  await assert.rejects(database.transaction(async () => { throw new Error('failure'); }), /failure/);
  assert.deepEqual(operations, ['BEGIN', 'ROLLBACK']);
  assert.equal(releasedWith, undefined);
});

test('rollback failure discards the client instead of returning it healthy', async () => {
  const rollbackFailure = new Error('rollback failure');
  let releasedWith;
  class Pool {
    on() {}
    async connect() {
      return { query: async text => { if (text === 'ROLLBACK') throw rollbackFailure; }, release: error => { releasedWith = error; } };
    }
  }
  const database = createDatabase(loadConfig({ DATABASE_URL: 'postgresql://db.example/test' }), Pool);
  await assert.rejects(database.transaction(async () => { throw new Error('business failure'); }), /business failure/);
  assert.equal(releasedWith, rollbackFailure);
});

test('request logging does not disclose URLs, credentials or exception messages', async t => {
  let logs = '';
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }),
    logger: { level: 'info', stream: { write: chunk => { logs += chunk; } } } });
  t.after(() => app.close());
  app.get('/failure', async () => { throw new Error('secret-error'); });
  await app.inject({ url: '/failure?token=secret-query', headers: { authorization: 'Bearer secret-header' } });
  assert.ok(logs.includes('INTERNAL_ERROR'));
  for (const secret of ['secret-error', 'secret-query', 'secret-header']) assert.ok(!logs.includes(secret));
});
