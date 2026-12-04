import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fixture } from './postgres.test.mjs';
import { authSettings } from '../helpers/auth-settings.mjs';
import { migrate, readMigrations } from '../../src/infrastructure/migrations.mjs';
import { hashPassword, verifyPassword } from '../../src/modules/auth/passwords.mjs';
import { deliverEmail } from '../../src/email/delivery.mjs';
import { buildApp } from '../../src/app.mjs';

const oldPassword = 'correct horse battery staple';
const newPassword = 'a new correct horse battery staple';
const headers = { origin: 'http://localhost:5173', 'x-csrf-protection': '1' };
const post = (app, path, payload) => app.inject({ method: 'POST', url: `/api/v1/auth/${path}`, payload, headers });

async function seed(db, encoded, name, role = 'customer') {
  const id = randomUUID();
  const email = `${name}@example.com`;
  await db.query(`INSERT INTO public.users(id,email,password_hash,role,mfa_enabled,email_verified_at)
    VALUES($1,$2,$3,$4,$5,clock_timestamp())`, [id, email, encoded, role, role !== 'customer']);
  return { id, email };
}

async function getToken(db, app, settings, user) {
  const response = await post(app, 'password-reset-requests', { email: user.email });
  assert.equal(response.statusCode, 202);
  const row = (await db.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    WHERE i.user_id=$1 AND i.purpose='reset_password' ORDER BY i.created_at DESC LIMIT 1`, [user.id])).rows[0];
  let token;
  await deliverEmail(db, row.id, settings, { send: async message => {
    assert.match(message.text, /\/auth\/reset-password#token=/);
    token = message.text.split('#token=')[1];
    return { status: 'accepted' };
  } });
  return token;
}

async function resetAndRevoke(db, app, settings, encoded) {
  const user = await seed(db, encoded, 'reset-owner');
  const login = await post(app, 'login', { email: user.email, password: oldPassword });
  assert.equal(login.statusCode, 200);
  const token = await getToken(db, app, settings, user);
  assert.equal((await post(app, 'verify-email', { token })).statusCode, 400);
  const result = await post(app, 'password-resets', { token, password: newPassword });
  assert.equal(result.statusCode, 204);
  assert.match(result.headers['set-cookie'], /Max-Age=0/);
  const oldAccess = login.json().data.access_token;
  assert.equal((await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${oldAccess}` } })).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {},
    headers: { ...headers, cookie: login.headers['set-cookie'].split(';')[0] } })).statusCode, 401);
  assert.equal((await post(app, 'login', { email: user.email, password: oldPassword })).statusCode, 401);
  assert.equal((await post(app, 'login', { email: user.email, password: newPassword })).statusCode, 200);
  assert.equal((await post(app, 'password-resets', { token, password: oldPassword })).statusCode, 400);
}

async function genericAndCooldown(db, app, settings, encoded) {
  const user = await seed(db, encoded, 'cooldown');
  const unknown = await post(app, 'password-reset-requests', { email: 'unknown@example.com' });
  const known = await post(app, 'password-reset-requests', { email: user.email });
  const repeated = await post(app, 'password-reset-requests', { email: user.email });
  assert.equal(unknown.statusCode, 202);
  assert.deepEqual(unknown.json(), known.json());
  assert.deepEqual(repeated.json(), known.json());
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.auth_tokens WHERE user_id=$1 AND purpose='reset_password'", [user.id])).rows[0].n, 1);
}

async function concurrentReset(db, app, settings, encoded) {
  const user = await seed(db, encoded, 'concurrent-reset');
  const token = await getToken(db, app, settings, user);
  const responses = await Promise.all([
    post(app, 'password-resets', { token, password: newPassword }),
    post(app, 'password-resets', { token, password: 'another strong password for reset' })
  ]);
  assert.deepEqual(responses.map(r => r.statusCode).sort(), [204, 400]);
}

async function mfaUnchanged(db, app, settings, encoded) {
  const user = await seed(db, encoded, 'admin-reset', 'admin');
  const token = await getToken(db, app, settings, user);
  assert.equal((await post(app, 'password-resets', { token, password: newPassword })).statusCode, 204);
  const row = (await db.query('SELECT role,mfa_enabled FROM public.users WHERE id=$1', [user.id])).rows[0];
  assert.equal(row.role, 'admin');
  assert.equal(row.mfa_enabled, true);
  const login = await post(app, 'login', { email: user.email, password: newPassword });
  assert.equal(login.statusCode, 403);
  assert.equal(login.json().error.code, 'MFA_REQUIRED');
  assert.equal(login.headers['set-cookie'], undefined);
}

async function expiredReset(db, app, encoded) {
  const user = await seed(db, encoded, 'expired-reset');
  const token = randomBytes(32).toString('base64url');
  const { createHash } = await import('node:crypto');
  await db.query(`INSERT INTO public.auth_tokens(id,user_id,purpose,token_hash,created_at,expires_at)
    VALUES($1,$2,'reset_password',$3,clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 minute')`,
  [randomUUID(), user.id, createHash('sha256').update(token).digest('hex')]);
  assert.equal((await post(app, 'password-resets', { token, password: newPassword })).statusCode, 400);
  const row = (await db.query('SELECT password_hash FROM public.users WHERE id=$1', [user.id])).rows[0];
  assert.equal(await verifyPassword(oldPassword, row.password_hash), true);
}

test('password reset uses one-time email proof and revokes sessions without bypassing MFA', { timeout: 60000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const settings = { enabled: true, payloadKey: randomBytes(32).toString('base64'), actionOrigin: 'http://localhost:5173' };
  const app = buildApp({ config: { ...config, email: settings, auth: authSettings }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const encoded = await hashPassword(oldPassword);
  await t.test('uniform request response and per-user send cooldown', () => genericAndCooldown(database, app, settings, encoded));
  await t.test('reset changes password revokes JWT/refresh and rejects replay', () => resetAndRevoke(database, app, settings, encoded));
  await t.test('two concurrent resets can consume proof only once', () => concurrentReset(database, app, settings, encoded));
  await t.test('admin password reset does not remove MFA or grant a session', () => mfaUnchanged(database, app, settings, encoded));
  await t.test('expired reset cannot change a password', () => expiredReset(database, app, encoded));
  await t.test('email change invalidates a previously issued reset link', async () => {
    const user = await seed(database, encoded, 'email-changed');
    const token = await getToken(database, app, settings, user);
    await database.query("UPDATE public.users SET email='new-address@example.com' WHERE id=$1", [user.id]);
    assert.equal((await post(app, 'password-resets', { token, password: newPassword })).statusCode, 400);
  });
});
