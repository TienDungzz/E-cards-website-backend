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

const password = 'correct horse battery staple';
const headers = { origin: 'http://localhost:5173', 'x-csrf-protection': '1' };
const post = (app, path, payload, token, extra = {}) => app.inject({ method: 'POST', url: `/api/v1/auth/${path}`,
  headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra }, payload });
const finish = (app, user, pending, response) => post(app, 'mfa/registration-verifications', {
  challenge_id: pending.challenge_id, enrollment_token: pending.enrollment_token, response
}, user.token);

async function customer(database, app, encoded, name) {
  const id = randomUUID(), email = `${name}@example.com`;
  await database.query(`INSERT INTO public.users(id,email,password_hash,email_verified_at)
    VALUES($1,$2,$3,clock_timestamp())`, [id, email, encoded]);
  const response = await post(app, 'login', { email, password });
  assert.equal(response.statusCode, 200);
  return { id, email, token: response.json().data.access_token, cookie: response.headers['set-cookie'].split(';')[0] };
}

async function begin(app, user) {
  const result = await post(app, 'mfa/registration-options', { password, label: 'My passkey' }, user.token);
  assert.equal(result.statusCode, 200, result.body);
  const pending = result.json().data;
  assert.equal(pending.public_key.authenticatorSelection.userVerification, 'required');
  assert.equal(pending.public_key.attestation, 'none');
  assert.equal(pending.public_key.user.id, Buffer.from(user.id).toString('base64url'));
  return pending;
}

async function enrollmentSuccess(database, app, encoded) {
  const user = await customer(database, app, encoded, 'enroll-success'), key = virtualPasskey();
  const pending = await begin(app, user), response = key.registration(pending.public_key.challenge);
  const results = await Promise.all([finish(app, user, pending, response), finish(app, user, pending, response)]);
  assert.equal(results.filter(r => r.statusCode === 201).length, 1, results.map(r => r.body).join('\n'));
  assert.ok(results.some(r => [401, 403].includes(r.statusCode)));
  const accepted = results.find(r => r.statusCode === 201);
  assert.equal(accepted.json().data.reauthentication_required, true);
  assert.equal(accepted.json().data.access_token, undefined);
  assert.match(accepted.headers['set-cookie'], /Max-Age=0/);
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.webauthn_credentials WHERE user_id=$1', [user.id])).rows[0].n, 1);
  assert.equal((await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${user.token}` } })).statusCode, 401);
  assert.equal((await post(app, 'refresh', {}, null, { cookie: user.cookie })).statusCode, 401);
  const login = await post(app, 'login', { email: user.email, password });
  assert.equal(login.statusCode, 202);
  const p = login.json().data;
  const completed = await post(app, 'mfa/login-verifications', { challenge_id: p.challenge_id, login_token: p.login_token,
    response: key.assertion(p.public_key.challenge) });
  assert.equal(completed.statusCode, 200, completed.body);
  assert.equal((await post(app, 'mfa/registration-options', { password }, completed.json().data.access_token)).statusCode, 403);
}

async function enrollmentGuards(database, app, encoded) {
  const user = await customer(database, app, encoded, 'enroll-guards');
  assert.equal((await post(app, 'mfa/registration-options', { password })).statusCode, 401);
  assert.equal((await post(app, 'mfa/registration-options', { password: 'wrong password' }, user.token)).statusCode, 401);
  assert.equal((await post(app, 'mfa/registration-options', { password }, user.token, { 'x-csrf-protection': '' })).statusCode, 403);
  assert.equal((await post(app, 'mfa/registration-options', { password }, user.token, { origin: 'http://127.0.0.1:5173' })).statusCode, 403);
  assert.equal((await post(app, 'mfa/registration-options', { password, role: 'admin' }, user.token)).statusCode, 400);
  for (const role of ['staff', 'admin']) {
    await database.query('UPDATE public.users SET role=$2 WHERE id=$1', [user.id, role]);
    const login = await post(app, 'login', { email: user.email, password });
    assert.equal(login.statusCode, 403);
    assert.equal(login.json().data, undefined);
    assert.equal((await post(app, 'mfa/registration-options', { password }, user.token)).statusCode, 401);
  }
  assert.equal((await database.query('SELECT count(*)::int AS n FROM public.mfa_challenges WHERE user_id=$1', [user.id])).rows[0].n, 0);
}

async function enrollmentFailures(database, app, encoded) {
  const user = await customer(database, app, encoded, 'enroll-failures'), key = virtualPasskey();
  for (const options of [{ origin: 'https://evil.example' }, { rpId: 'wrong.example' }, { uv: false }]) {
    const pending = await begin(app, user);
    assert.equal((await finish(app, user, pending, key.registration(pending.public_key.challenge, options))).statusCode, 401);
  }
  const pending = await begin(app, user);
  for (let index = 0; index < 5; index++) {
    assert.equal((await finish(app, user, pending, key.registration('wrong-challenge'))).statusCode, 401);
  }
  assert.equal((await finish(app, user, pending, key.registration(pending.public_key.challenge))).statusCode, 401);
  const row = (await database.query('SELECT attempts,consumed_at FROM public.mfa_challenges WHERE id=$1', [pending.challenge_id])).rows[0];
  assert.equal(row.attempts, 5); assert.ok(row.consumed_at);
  assert.equal((await database.query('SELECT mfa_enabled FROM public.users WHERE id=$1', [user.id])).rows[0].mfa_enabled, false);
}

async function challengeScope(database, app, encoded) {
  const user = await customer(database, app, encoded, 'enroll-scope'), key = virtualPasskey();
  const pending = await begin(app, user), response = key.registration(pending.public_key.challenge);
  const secondLogin = await post(app, 'login', { email: user.email, password });
  assert.equal((await finish(app, { ...user, token: secondLogin.json().data.access_token }, pending, response)).statusCode, 401);
  const other = await customer(database, app, encoded, 'enroll-other');
  assert.equal((await finish(app, other, pending, response)).statusCode, 401);
  assert.equal((await finish(app, user, { ...pending, enrollment_token: 'A'.repeat(43) }, response)).statusCode, 401);
  const wrongPurpose = await post(app, 'mfa/login-verifications', { challenge_id: pending.challenge_id,
    login_token: pending.enrollment_token, response: key.assertion(pending.public_key.challenge) });
  assert.equal(wrongPurpose.statusCode, 401);
  assert.equal((await database.query('SELECT attempts FROM public.mfa_challenges WHERE id=$1', [pending.challenge_id])).rows[0].attempts, 0);
  await database.query(`UPDATE public.mfa_challenges SET created_at=clock_timestamp()-interval '10 minutes',
    expires_at=clock_timestamp()-interval '1 minute' WHERE id=$1`, [pending.challenge_id]);
  assert.equal((await finish(app, user, pending, response)).statusCode, 401);
  const replaced = await begin(app, user), newest = await begin(app, user);
  assert.equal((await finish(app, user, replaced, key.registration(replaced.public_key.challenge))).statusCode, 401);
  await database.query('UPDATE public.users SET password_hash=$2 WHERE id=$1', [user.id, 'changed-for-test']);
  assert.equal((await finish(app, user, newest, key.registration(newest.public_key.challenge))).statusCode, 401);
}

async function credentialHistory(database, app, encoded) {
  const user = await customer(database, app, encoded, 'enroll-history'), key = virtualPasskey();
  await database.query(`INSERT INTO public.webauthn_credentials(id,user_id,credential_id,public_key,rp_id,label,device_type,revoked_at)
    VALUES($1,$2,$3,$4,'localhost','revoked fixture','singleDevice',clock_timestamp())`, [randomUUID(), user.id, key.id, key.publicKey]);
  const result = await post(app, 'mfa/registration-options', { password }, user.token);
  assert.equal(result.statusCode, 403);
  assert.equal(result.json().error.code, 'MFA_ENROLLMENT_REQUIRES_RECOVERY');
  const other = await customer(database, app, encoded, 'enroll-duplicate');
  const pending = await begin(app, other);
  assert.equal((await finish(app, other, pending, key.registration(pending.public_key.challenge))).statusCode, 401);
  assert.equal((await database.query('SELECT mfa_enabled FROM public.users WHERE id=$1', [other.id])).rows[0].mfa_enabled, false);
  await assert.rejects(database.query(`UPDATE public.mfa_challenges SET session_id=(SELECT id FROM public.sessions WHERE user_id=$2 LIMIT 1)
    WHERE id=$1`, [pending.challenge_id, user.id]), { code: '23503' });
}

test('first customer passkey enrollment is scoped and revokes password-only sessions', { timeout: 60000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const settings = { ...authSettings, webauthn: webauthnSettings({ WEBAUTHN_RP_ID: 'localhost' }, authSettings.origins) };
  const app = buildApp({ config: { ...config, auth: settings }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const encoded = await hashPassword(password);
  await t.test('concurrent verify creates one credential, revokes old sessions and requires a real assertion', () => enrollmentSuccess(database, app, encoded));
  await t.test('JWT fresh password CSRF origin and role policy reject bypasses', () => enrollmentGuards(database, app, encoded));
  await t.test('wrong origin RP UV challenge and five failures cannot enable MFA', () => enrollmentFailures(database, app, encoded));
  await t.test('challenge binds purpose user session capability password and deadline', () => challengeScope(database, app, encoded));
  await t.test('revoked history and credential conflicts require recovery; cross-user session FK fails', () => credentialHistory(database, app, encoded));
});
