import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fixture } from './postgres.test.mjs';
import { migrate, readMigrations } from '../../dist/infrastructure/migrations.js';
import { buildApp } from '../../dist/app.js';
import { deliverEmail, expireEmailPayloads } from '../../dist/services/email.js';
import { sealPayload } from '../../dist/utils/email-payload.js';
import { enqueueOutbox } from '../../dist/infrastructure/outbox.js';
import { authRepository } from '../../dist/repositories/auth/registration.js';
import { createQueue, createWorker, dispatchOutbox } from '../../dist/infrastructure/queue.js';
import { setTimeout as delay } from 'node:timers/promises';

async function register(app, email) {
  return app.inject({ method: 'POST', url: '/api/v1/auth/register',
    payload: { email, password: 'correct horse battery staple', display_name: 'Test user' } });
}

async function emailJob(database, email) {
  return (await database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    JOIN public.users u ON u.id=i.user_id WHERE u.email=$1`, [email])).rows[0].id;
}

async function registerAndVerify(database, app, settings) {
  const email = 'first@example.com';
  const result = await register(app, email);
  assert.equal(result.statusCode, 201);
  assert.deepEqual(result.json(), { data: { status: 'verification_pending' } });
  assert.equal((await register(app, 'FIRST@example.com')).statusCode, 201);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.users')).rows[0].n, 1);
  const user = (await database.query('SELECT role,email_verified_at,password_hash FROM public.users')).rows[0];
  assert.equal(user.role, 'customer');
  assert.equal(user.email_verified_at, null);
  assert.ok(user.password_hash.startsWith('scrypt:1:'));
  const job = await emailJob(database, email);
  let calls = 0;
  let token;
  const gateway = { send: async message => {
    calls++;
    token = message.text.split('#token=')[1];
    assert.equal(message.to, email);
    assert.equal((await database.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND state='idle in transaction'")).rows[0].n, 0);
    return { status: 'accepted' };
  } };
  await deliverEmail(database, job, settings, gateway);
  await deliverEmail(database, job, settings, gateway);
  assert.equal(calls, 1);
  assert.equal((await database.query('SELECT payload_ciphertext FROM public.email_delivery_intents')).rows[0].payload_ciphertext, null);
  assert.equal((await database.query('SELECT token_hash FROM public.auth_tokens')).rows[0].token_hash, createHash('sha256').update(token).digest('hex'));
  const verify = () => app.inject({ method: 'POST', url: '/api/v1/auth/verify-email', payload: { token } });
  const responses = await Promise.all([verify(), verify()]);
  assert.deepEqual(responses.map(r => r.statusCode).sort(), [204, 400]);
  assert.ok((await database.query('SELECT email_verified_at FROM public.users')).rows[0].email_verified_at);
}

async function uncertainDelivery(database, app, settings) {
  await register(app, 'unknown@example.com');
  const id = await emailJob(database, 'unknown@example.com');
  let calls = 0;
  const gateway = { send: async () => { calls++; return { status: 'unknown' }; } };
  await deliverEmail(database, id, settings, gateway);
  await deliverEmail(database, id, settings, gateway);
  assert.equal(calls, 1);
  const row = (await database.query(`SELECT i.status,i.payload_ciphertext FROM public.email_delivery_intents i
    JOIN public.outbox_jobs o ON o.aggregate_id=i.id WHERE o.id=$1`, [id])).rows[0];
  assert.equal(row.status, 'unknown');
  assert.equal(row.payload_ciphertext, null);
}

async function expiredDelivery(database, app, settings) {
  await register(app, 'expired@example.com');
  const id = await emailJob(database, 'expired@example.com');
  await database.query('UPDATE public.auth_tokens SET used_at=clock_timestamp() WHERE user_id=(SELECT id FROM public.users WHERE email=\'expired@example.com\')');
  let called = false;
  await deliverEmail(database, id, settings, { send: async () => { called = true; } });
  assert.equal(called, false);
  await expireEmailPayloads(database);
  assert.equal((await database.query('SELECT status FROM public.outbox_jobs WHERE id=$1', [id])).rows[0].status, 'failed');
}

async function expiredToken(database, app, settings) {
  const userId = (await database.query("SELECT id FROM public.users WHERE email='first@example.com'")).rows[0].id;
  const token = randomBytes(32).toString('base64url');
  const tokenId = randomUUID();
  const intentId = randomUUID();
  const ciphertext = sealPayload({ to: 'first@example.com', token }, settings.payloadKey, `email:${intentId}:${userId}:verify_email`);
  const jobId = await database.transaction(async client => {
    await client.query(`INSERT INTO public.auth_tokens(id,user_id,purpose,token_hash,created_at,expires_at)
      VALUES($1,$2,'verify_email',$3,clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 minute')`,
    [tokenId, userId, createHash('sha256').update(token).digest('hex')]);
    await client.query(`INSERT INTO public.email_delivery_intents(id,user_id,auth_token_id,purpose,expires_at,payload_ciphertext)
      SELECT $1,user_id,id,purpose,expires_at,$3 FROM public.auth_tokens WHERE id=$2`, [intentId, tokenId, ciphertext]);
    return enqueueOutbox(client, { type: 'email.send', aggregateId: intentId, deduplicationKey: intentId });
  });
  await expireEmailPayloads(database);
  const status = await app.inject({ method: 'POST', url: '/api/v1/auth/verify-email', payload: { token } });
  assert.equal(status.statusCode, 400);
  await deliverEmail(database, jobId, settings, { send: async () => { throw new Error('Expired mail must not send'); } });
  const row = (await database.query('SELECT status,payload_ciphertext FROM public.email_delivery_intents WHERE id=$1', [intentId])).rows[0];
  assert.equal(row.status, 'expired');
  assert.equal(row.payload_ciphertext, null);
}

async function safeRetry(database, app, settings) {
  await register(app, 'retry@example.com');
  const id = await emailJob(database, 'retry@example.com');
  let calls = 0;
  const gateway = { send: async () => { calls++; return calls === 1 ? { status: 'retry', retryAfter: 5 } : { status: 'accepted' }; } };
  await deliverEmail(database, id, settings, gateway);
  await deliverEmail(database, id, settings, gateway);
  assert.equal(calls, 1);
  await database.query('UPDATE public.outbox_jobs SET available_at=clock_timestamp() WHERE id=$1', [id]);
  await deliverEmail(database, id, settings, gateway);
  assert.equal(calls, 2);
  assert.equal((await database.query('SELECT status,attempts FROM public.outbox_jobs WHERE id=$1', [id])).rows[0].status, 'completed');
}

async function registrationRollback(database) {
  const repository = authRepository(database);
  await assert.rejects(repository.register({ userId: randomUUID(), email: 'rollback@example.com', passwordHash: 'test-hash',
    displayName: null, tokenId: randomUUID(), tokenHash: randomBytes(32).toString('hex'), intentId: randomUUID(), ciphertext: null }));
  assert.equal((await database.query("SELECT count(*)::int AS n FROM public.users WHERE email='rollback@example.com'")).rows[0].n, 0);
}

async function queuedDelivery(database, app, settings, config) {
  await register(app, 'queue@example.com');
  const id = await emailJob(database, 'queue@example.com');
  const producer = createQueue(config);
  let calls = 0;
  const gateway = { send: async () => { calls++; return { status: 'accepted' }; } };
  const processors = { 'email.send': jobId => deliverEmail(database, jobId, settings, gateway) };
  const consumer = createWorker(config, database, {}, processors);
  try {
    await dispatchOutbox(database, producer.queue, processors);
    const deadline = Date.now() + 10000;
    let complete = false;
    while (Date.now() < deadline) {
      if ((await database.query('SELECT status FROM public.outbox_jobs WHERE id=$1', [id])).rows[0].status === 'completed') {
        complete = true;
        break;
      }
      await delay(50);
    }
    assert.equal(complete, true);
    assert.equal(calls, 1);
  } finally {
    await consumer.close();
    try { await producer.queue.obliterate({ force: true }); } finally { await producer.close(); }
  }
}

async function recoveredSending(database, app, settings, active) {
  const email = active ? 'active-lease@example.com' : 'crashed@example.com';
  await register(app, email);
  const id = await emailJob(database, email);
  await database.query(`UPDATE public.email_delivery_intents SET status='sending',attempt_id=$2,
    lease_until=clock_timestamp()+make_interval(secs => $3::int) WHERE id=(SELECT aggregate_id FROM public.outbox_jobs WHERE id=$1)`,
  [id, randomUUID(), active ? 60 : -60]);
  await database.query('UPDATE public.outbox_jobs SET status=\'running\',locked_until=clock_timestamp()-interval \'1 minute\' WHERE id=$1', [id]);
  await dispatchOutbox(database, { getJob: async () => undefined, add: async () => {} }, { 'email.send': true });
  let calls = 0;
  await deliverEmail(database, id, settings, { send: async () => { calls++; return { status: 'accepted' }; } });
  const row = (await database.query(`SELECT i.status,i.payload_ciphertext,i.lease_until
    FROM public.email_delivery_intents i JOIN public.outbox_jobs o ON o.aggregate_id=i.id WHERE o.id=$1`, [id])).rows[0];
  assert.equal(calls, 0);
  assert.equal(row.status, active ? 'sending' : 'unknown');
  assert.equal(row.payload_ciphertext === null, !active);
  assert.equal(row.lease_until === null, !active);
}

test('registration and email verification are durable private and single-use', { timeout: 45000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const settings = { enabled: true, payloadKey: randomBytes(32).toString('base64'), actionOrigin: 'http://localhost:5173' };
  const app = buildApp({ config: { ...config, email: settings }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  await t.test('duplicate registration, delivery outside transaction and token replay', () => registerAndVerify(database, app, settings));
  await t.test('unknown delivery does not resend and discards encrypted token', () => uncertainDelivery(database, app, settings));
  await t.test('used token is never sent again', () => expiredDelivery(database, app, settings));
  await t.test('expired token is rejected and ciphertext is cleaned', () => expiredToken(database, app, settings));
  await t.test('429 retry preserves payload but respects durable backoff', () => safeRetry(database, app, settings));
  await t.test('failed intent insert rolls back user token and outbox', () => registrationRollback(database));
  await t.test('BullMQ dispatches email through external gateway processor', () => queuedDelivery(database, app, settings, config));
  await t.test('dispatcher cannot hide an expired email sending lease', () => recoveredSending(database, app, settings, false));
  await t.test('dispatcher cannot steal an active email sending lease', () => recoveredSending(database, app, settings, true));
});
