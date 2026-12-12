import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../dist/utils/auth/passwords.js';
import { sealPayload, openPayload } from '../dist/utils/email-payload.js';
import { createEmailGateway } from '../dist/gateways/email.js';
import { loadConfig } from '../dist/config/index.js';
import { buildApp } from '../dist/app.js';
import { claimDelivery } from '../dist/repositories/email.js';

test('password hashes use salted bounded scrypt and verify without plaintext persistence', async () => {
  const password = 'correct horse battery staple';
  const encoded = await hashPassword(password);
  assert.ok(!encoded.includes(password));
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('incorrect password', encoded), false);
  assert.equal(await verifyPassword(password, encoded.replace('131072', '99999999')), false);
  await assert.rejects(hashPassword('short'));
});

test('email ciphertext binds intent context and rejects tampering or a different key', () => {
  const key = randomBytes(32).toString('base64');
  const encrypted = sealPayload({ token: 'private-token' }, key, 'intent-a');
  assert.ok(!encrypted.includes('private-token'));
  assert.deepEqual(openPayload(encrypted, key, 'intent-a'), { token: 'private-token' });
  assert.throws(() => openPayload(encrypted, key, 'intent-b'));
  assert.throws(() => openPayload(encrypted, randomBytes(32).toString('base64'), 'intent-a'));
});

test('enabled email configuration requires a server-owned action origin and encryption key', () => {
  const env = { APP_ENV: 'test', EMAIL_PROVIDER: 'sendgrid', EMAIL_FROM_ADDRESS: 'sender@example.com',
    EMAIL_ACTION_BASE_URL: 'http://localhost:5173', SENDGRID_API_KEY: 'test-only', EMAIL_PAYLOAD_KEY: randomBytes(32).toString('base64') };
  assert.equal(loadConfig(env).email.actionOrigin, 'http://localhost:5173');
  for (const origin of ['http://untrusted.example', 'https://user:secret@example.com', 'https://example.com/path', 'https://example.com/?redirect=bad']) {
    assert.throws(() => loadConfig({ ...env, EMAIL_ACTION_BASE_URL: origin }));
  }
  assert.throws(() => loadConfig({ ...env, EMAIL_PAYLOAD_KEY: 'weak-key' }));
  assert.throws(() => loadConfig({ ...env, EMAIL_PROVIDER: 'client-selected' }));
});

test('SendGrid adapter maps acceptance and safe failures without leaking provider bodies', async () => {
  const settings = { enabled: true, from: 'sender@example.com', apiKey: 'server-private-key' };
  const message = { to: 'user@example.com', subject: 'Verify', text: 'test' };
  let request;
  const gateway = createEmailGateway(settings, { fetcher: async (url, options) => {
    request = { url, options };
    return new Response(null, { status: 202, headers: { 'x-message-id': 'provider-id' } });
  } });
  assert.deepEqual(await gateway.send(message), { status: 'accepted', providerMessageId: 'provider-id' });
  assert.equal(request.url, 'https://api.sendgrid.com/v3/mail/send');
  assert.equal(request.options.redirect, 'error');
  assert.equal(JSON.parse(request.options.body).from.email, settings.from);
  for (const [status, expected] of [[400, 'rejected'], [401, 'rejected'], [429, 'retry'], [500, 'unknown']]) {
    const adapter = createEmailGateway(settings, { fetcher: async () => new Response('private provider details', { status }) });
    const result = await adapter.send(message);
    assert.equal(result.status, expected);
    assert.ok(!JSON.stringify(result).includes('private'));
  }
  const timeout = createEmailGateway(settings, { fetcher: async () => { throw new Error('private network details'); } });
  assert.deepEqual(await timeout.send(message), { status: 'unknown' });
});

test('registration rejects client roles and refuses to pretend email is configured', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    database: { close: async () => {} }, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const payload = { email: 'user@example.com', password: 'correct horse battery staple' };
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { ...payload, role: 'admin' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload })).statusCode, 503);
  assert.throws(() => loadConfig({ EMAIL_PROVIDER: 'sendgrid', SENDGRID_API_KEY: 'private' }));
});

test('password reset refuses unavailable email and rejects client-controlled account fields', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    database: { close: async () => {} }, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const request = payload => app.inject({ method: 'POST', url: '/api/v1/auth/password-reset-requests', payload });
  assert.equal((await request({ email: 'user@example.com' })).statusCode, 503);
  assert.equal((await request({ email: 'user@example.com', user_id: 'other-user' })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/password-resets',
    payload: { token: 'A'.repeat(43), password: 'short' } })).statusCode, 400);
});

test('registration and email verification map database outages to 503 SERVICE_UNAVAILABLE', async t => {
  const emailEnv = { APP_ENV: 'test', EMAIL_PROVIDER: 'sendgrid', EMAIL_FROM_ADDRESS: 'sender@example.com',
    EMAIL_ACTION_BASE_URL: 'http://localhost:5173', SENDGRID_API_KEY: 'test-only', EMAIL_PAYLOAD_KEY: randomBytes(32).toString('base64') };
  const failing = { query: async () => { throw new Error('db down'); }, transaction: async () => { throw new Error('db down'); }, close: async () => {} };
  const app = buildApp({ config: loadConfig(emailEnv), logger: false, database: failing, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const reg = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'user@example.com', password: 'correct horse battery staple' } });
  assert.equal(reg.statusCode, 503);
  assert.equal(reg.json().error.code, 'SERVICE_UNAVAILABLE');
  const verify = await app.inject({ method: 'POST', url: '/api/v1/auth/verify-email', payload: { token: 'A'.repeat(43) } });
  assert.equal(verify.statusCode, 503);
  assert.equal(verify.json().error.code, 'SERVICE_UNAVAILABLE');
});

test('email claimDelivery reconciles outbox status when intent is already finalized', async () => {
  for (const [intentStatus, expectedOutbox] of [['accepted', 'completed'], ['rejected', 'failed'], ['unknown', 'failed']]) {
    const updates = [];
    const database = { transaction: callback => callback({ query: async (sql, values) => {
      if (sql.includes('FROM public.outbox_jobs')) return { rows: [{ id: 'job-1', type: 'email.send', aggregate_id: 'intent-1', status: 'pending', attempts: 1, available: true }] };
      if (sql.includes('FROM public.email_delivery_intents')) return { rows: [{ id: 'intent-1', purpose: 'verify_email', status: intentStatus, expired: false, sending_leased: false, used_at: null, user_status: 'active' }] };
      updates.push({ sql, values });
      return { rows: [] };
    } }) };
    assert.equal(await claimDelivery(database, 'job-1'), undefined);
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0].values, ['job-1', expectedOutbox]);
  }
});
