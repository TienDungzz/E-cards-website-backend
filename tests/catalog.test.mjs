import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config/index.mjs';
import { buildApp } from '../src/app.mjs';

test('catalog routes expose only public fields and reject unsupported filters', async t => {
  const queries = [];
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    rateStore: { consume: async () => ({ allowed: true }) },
    database: { close: async () => {}, query: async sql => {
      queries.push(sql);
      return { rows: [{ id: 1, code: 'birthday', label_vi: 'Birthday', label_en: 'Birthday', internal: 'private' }] };
    } } });
  t.after(() => app.close());
  const result = await app.inject('/api/v1/occasions');
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().data[0].internal, undefined);
  assert.match(queries[0], /WHERE is_active=true/);
  assert.equal((await app.inject('/api/v1/card-styles?sort=internal')).statusCode, 400);
});

test('catalog dependency failures stay safe while liveness bypasses limiter outage', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    database: { close: async () => {}, query: async () => { throw new Error('private database details'); } } });
  t.after(() => app.close());
  const response = await app.inject('/api/v1/card-styles');
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes('private'));
  for (let index = 0; index < 70; index++) assert.equal((await app.inject('/health')).statusCode, 200);
});
