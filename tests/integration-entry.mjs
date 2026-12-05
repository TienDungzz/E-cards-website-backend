if (process.env.INTEGRATION_DOCKER_LOCAL !== '1') throw new Error('Integration tests require an explicitly isolated Docker environment.');
if (!process.env.REDIS_TEST_URL) throw new Error('Integration Redis URL is required.');
await import('./integration/redis.test.mjs');
await import('./integration/postgres.test.mjs');
await import('./integration/registration.test.mjs');
await import('./integration/sessions.test.mjs');
await import('./integration/password-reset.test.mjs');
await import('./integration/authorization.test.mjs');
await import('./integration/mfa.test.mjs');
