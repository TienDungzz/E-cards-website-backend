import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fixture } from './postgres.test.mjs';
import { authSettings } from '../helpers/auth-settings.mjs';
import { virtualPasskey } from '../helpers/virtual-passkey.mjs';
import { webauthnSettings } from '../../src/modules/auth/webauthn-config.mjs';
import { buildApp } from '../../src/app.mjs';
import { migrate, readMigrations } from '../../src/infrastructure/migrations.mjs';
import { hashPassword } from '../../src/modules/auth/passwords.mjs';

const headers = { origin: 'http://localhost:5173', 'x-csrf-protection': '1' };
const password = 'correct horse battery staple';
const post = (app, path, payload, cookie) => app.inject({ method: 'POST', url: `/api/v1/auth/${path}`,
  headers: { ...headers, ...(cookie ? { cookie } : {}) }, payload });
const finish = (app, pending, response) => post(app, 'mfa/login-verifications', {
  challenge_id: pending.challenge_id, login_token: pending.login_token, response
});

async function seed(database, encoded, name, role = 'admin') {
  const id = randomUUID(), key = virtualPasskey(), credentialId = randomUUID();
  await database.query(`INSERT INTO public.users(id,email,password_hash,role,mfa_enabled,email_verified_at)
    VALUES($1,$2,$3,$4,true,clock_timestamp())`, [id, `${name}@example.com`, encoded, role]);
  await database.query(`INSERT INTO public.webauthn_credentials(id,user_id,credential_id,public_key,rp_id,label,device_type)
    VALUES($1,$2,$3,$4,'localhost','test fixture','singleDevice')`, [credentialId, id, key.id, key.publicKey]);
  return { id, key, credentialId, email: `${name}@example.com` };
}

async function begin(app, user) {
  const response = await post(app, 'login', { email: user.email, password });
  assert.equal(response.statusCode, 202);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.json().data.access_token, undefined);
  assert.equal(response.json().data.public_key.userVerification, 'required');
  return response.json().data;
}

async function success(database, app, encoded) {
  const user = await seed(database, encoded, 'mfa-success');
  const pending = await begin(app, user);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1', [user.id])).rows[0].n, 0);
  const response = user.key.assertion(pending.public_key.challenge);
  const results = await Promise.all([finish(app, pending, response), finish(app, pending, response)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 401]);
  const accepted = results.find(r => r.statusCode === 200);
  const token = accepted.json().data.access_token;
  const me = await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });
  assert.equal(me.statusCode, 200); assert.equal(me.json().data.role, 'admin');
  const refreshed = await post(app, 'refresh', {}, accepted.headers['set-cookie'].split(';')[0]);
  assert.equal(refreshed.statusCode, 200);
  await database.query('UPDATE public.webauthn_credentials SET revoked_at=clock_timestamp() WHERE id=$1', [user.credentialId]);
  assert.equal((await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } })).statusCode, 401);
}

async function invalidProofs(database, app, encoded) {
  const user = await seed(database, encoded, 'mfa-invalid', 'staff');
  for (const options of [{ origin: 'https://evil.example' }, { rpId: 'wrong.example' }, { uv: false }]) {
    const pending = await begin(app, user);
    assert.equal((await finish(app, pending, user.key.assertion(pending.public_key.challenge, options))).statusCode, 401);
  }
  const pending = await begin(app, user);
  const wrong = virtualPasskey().assertion(pending.public_key.challenge);
  wrong.id = user.key.id; wrong.rawId = user.key.id;
  for (let index = 0; index < 5; index++) assert.equal((await finish(app, pending, wrong)).statusCode, 401);
  assert.equal((await finish(app, pending, user.key.assertion(pending.public_key.challenge))).statusCode, 401);
  assert.equal((await database.query('SELECT attempts FROM public.mfa_challenges WHERE id=$1', [pending.challenge_id])).rows[0].attempts, 5);
}

async function invalidatedChallenge(database, app, encoded) {
  const user = await seed(database, encoded, 'mfa-invalidated');
  const pending = await begin(app, user);
  await database.query("UPDATE public.users SET password_hash='changed-for-test' WHERE id=$1", [user.id]);
  assert.equal((await finish(app, pending, user.key.assertion(pending.public_key.challenge))).statusCode, 401);
  assert.ok((await database.query('SELECT consumed_at FROM public.mfa_challenges WHERE id=$1', [pending.challenge_id])).rows[0].consumed_at);
}

async function expiryAndCounter(database, app, encoded) {
  const user = await seed(database, encoded, 'mfa-expiry');
  const expired = await begin(app, user);
  await database.query(`UPDATE public.mfa_challenges SET created_at=clock_timestamp()-interval '10 minutes',
    expires_at=clock_timestamp()-interval '1 minute' WHERE id=$1`, [expired.challenge_id]);
  assert.equal((await finish(app, expired, user.key.assertion(expired.public_key.challenge))).statusCode, 401);
  const pending = await begin(app, user);
  await database.query('UPDATE public.webauthn_credentials SET sign_count=10 WHERE id=$1', [user.credentialId]);
  assert.equal((await finish(app, pending, user.key.assertion(pending.public_key.challenge, { counter: 9 }))).statusCode, 401);
  const foreign = await seed(database, encoded, 'mfa-foreign');
  assert.equal((await finish(app, pending, foreign.key.assertion(pending.public_key.challenge))).statusCode, 401);
  const wrongCapability = { ...pending, login_token: 'A'.repeat(43) };
  assert.equal((await finish(app, wrongCapability, user.key.assertion(pending.public_key.challenge, { counter: 11 }))).statusCode, 401);
}

async function staffPolicy(database, app, encoded) {
  const user = await seed(database, encoded, 'mfa-staff-valid', 'staff');
  const pending = await begin(app, user);
  const response = await finish(app, pending, user.key.assertion(pending.public_key.challenge));
  assert.equal(response.statusCode, 200);
  const authorization = `Bearer ${response.json().data.access_token}`;
  assert.equal((await app.inject({ url: '/test/mfa-admin', headers: { authorization } })).statusCode, 200);
  assert.equal((await app.inject({ url: '/test/mfa-release', headers: { authorization } })).statusCode, 403);
}

test('WebAuthn login verifies real assertions before creating privileged sessions', { timeout: 60000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const settings = { ...authSettings, webauthn: webauthnSettings({ WEBAUTHN_RP_ID: 'localhost' }, authSettings.origins) };
  const app = buildApp({ config: { ...config, auth: settings }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  app.get('/test/mfa-admin', { preHandler: app.authorization.capability('admin.access') }, async () => ({ data: 'test policy' }));
  app.get('/test/mfa-release', { preHandler: app.authorization.capability('templates.release') }, async () => ({ data: 'test policy' }));
  const encoded = await hashPassword(password);
  await t.test('pending has no tokens; assertion succeeds once; refresh works; revoke credential revokes session', () => success(database, app, encoded));
  await t.test('wrong origin RP UV signature and attempt exhaustion never grant sessions', () => invalidProofs(database, app, encoded));
  await t.test('password reset or identity change invalidates pending password proof', () => invalidatedChallenge(database, app, encoded));
  await t.test('expired challenge counter rollback foreign credential and wrong capability are rejected', () => expiryAndCounter(database, app, encoded));
  await t.test('staff after MFA can enter admin but cannot release a template', () => staffPolicy(database, app, encoded));
});
