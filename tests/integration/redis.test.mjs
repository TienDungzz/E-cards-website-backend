import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { loadConfig } from '../../src/config/index.mjs';
import { createRedis } from '../../src/infrastructure/redis.mjs';
import { redisRateStore } from '../../src/middlewares/rate-limit.mjs';

test('real Redis enforces a shared atomic limit across concurrent requests', { skip: !process.env.REDIS_TEST_URL }, async t => {
  const config = loadConfig({ APP_ENV: 'test', REDIS_URL: process.env.REDIS_TEST_URL,
    REDIS_CA_CERT_PATH: process.env.REDIS_TEST_CA_CERT_PATH });
  const client = createRedis(config);
  const key = `ecards-integration:${randomUUID()}`;
  t.after(async () => { try { if (client.status === 'ready') await client.del(key); } finally { client.disconnect(); } });
  await client.connect();
  const store = redisRateStore(client);
  const result = await Promise.all(Array.from({ length: 100 }, () => store.consume(key, 10, 10000)));
  assert.equal(result.filter(value => value.allowed).length, 10);
  assert.ok(await client.pttl(key) > 0);
});
