import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/index.js';
import { databaseOptions } from '../dist/infrastructure/database.js';
import { buildApp } from '../dist/app.js';
import { memoryRateStore } from '../dist/middlewares/rate-limit.js';

test('PostgreSQL connection limits are bounded and cannot be overwritten by URI parameters', () => {
  const base = { DATABASE_URL: 'postgresql://user:password@localhost/test' };
  const config = loadConfig(base);
  assert.equal(databaseOptions(config).options, '-c transaction_timeout=10000 -c idle_in_transaction_session_timeout=5000');
  for (const key of ['DATABASE_TRANSACTION_TIMEOUT_MS', 'DATABASE_IDLE_TRANSACTION_TIMEOUT_MS']) {
    assert.throws(() => loadConfig({ ...base, [key]: '0' }));
    assert.throws(() => loadConfig({ ...base, [key]: '999999' }));
  }
  for (const key of ['options', 'statement_timeout', 'query_timeout', 'idle_in_transaction_session_timeout']) {
    assert.throws(() => databaseOptions({ ...config, databaseUrl: `${base.DATABASE_URL}?${key}=0` }));
  }
});

test('auth write and webhook endpoint groups enforce separate shared budgets', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false, rateStore: memoryRateStore() });
  t.after(() => app.close());
  for (const route of ['/api/v1/auth/probe-a', '/api/v1/auth/probe-b', '/api/v1/billing/webhooks/probe', '/write']) {
    app.post(route, async () => ({ data: 'test only' }));
  }
  for (let index = 0; index < 10; index++) {
    const url = index % 2 ? '/api/v1/auth/probe-a' : '/api/v1/auth/probe-b';
    assert.equal((await app.inject({ method: 'POST', url })).statusCode, 200);
  }
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/probe-a' })).statusCode, 429);
  for (let index = 0; index < 10; index++) assert.equal((await app.inject({ method: 'POST', url: '/write' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'POST', url: '/write' })).statusCode, 429);
  for (let index = 0; index < 300; index++) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/billing/webhooks/probe' })).statusCode, 200);
  }
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/billing/webhooks/probe' })).statusCode, 429);
});
