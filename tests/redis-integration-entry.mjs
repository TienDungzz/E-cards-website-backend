if (!process.env.REDIS_TEST_URL) {
  throw new Error('Set REDIS_TEST_URL to an isolated Redis service before running test:integration:redis.');
}
await import('./integration/redis.test.mjs');
