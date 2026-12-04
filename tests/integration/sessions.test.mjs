import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { SignJWT } from 'jose';
import { fixture } from './postgres.test.mjs';
import { authSettings } from '../helpers/auth-settings.mjs';
import { hashPassword } from '../../src/modules/auth/passwords.mjs';
import { migrate, readMigrations } from '../../src/infrastructure/migrations.mjs';
import { buildApp } from '../../src/app.mjs';

const password = 'correct horse battery staple';
const browserHeaders = { origin: 'http://localhost:5173', 'x-csrf-protection': '1' };
const cookie = response => response.headers['set-cookie'].split(';')[0];
const access = response => response.json().data.access_token;
const bearer = token => ({ authorization: `Bearer ${token}` });
const hash = value => createHash('sha256').update(value).digest('hex');

async function seed(database, encoded, name, { role = 'customer', verified = true, mfa = false } = {}) {
  const email = `${name}@example.com`;
  const id = randomUUID();
  await database.query(`INSERT INTO public.users(id,email,password_hash,role,mfa_enabled,email_verified_at)
    VALUES($1,$2,$3,$4,$5,CASE WHEN $6 THEN clock_timestamp() ELSE NULL END)`, [id, email, encoded, role, mfa, verified]);
  return { id, email };
}

const login = (app, email, secret = password) => app.inject({ method: 'POST', url: '/api/v1/auth/login',
  headers: browserHeaders, payload: { email, password: secret } });
const refresh = (app, value) => app.inject({ method: 'POST', url: '/api/v1/auth/refresh',
  headers: { ...browserHeaders, cookie: value }, payload: {} });
const me = (app, token) => app.inject({ url: '/api/v1/auth/me', headers: bearer(token) });

async function loginChecks(database, app, encoded) {
  const user = await seed(database, encoded, 'login');
  const response = await login(app, user.email.toUpperCase());
  assert.equal(response.statusCode, 200);
  const data = response.json().data;
  assert.equal(data.user.role, 'customer');
  assert.equal(data.user.password_hash, undefined);
  assert.equal(data.refresh_token, undefined);
  assert.match(response.headers['set-cookie'], /HttpOnly/);
  assert.match(response.headers['set-cookie'], /SameSite=Lax/);
  assert.equal((await me(app, access(response))).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/v1/auth/me', headers: { cookie: cookie(response) } })).statusCode, 401);
  const duplicate = await refresh(app, `${cookie(response)}; ${cookie(response)}`);
  assert.equal(duplicate.statusCode, 401);
  assert.equal((await me(app, access(response))).statusCode, 200);
  const stored = (await database.query(`SELECT t.token_hash,s.expires_at FROM public.refresh_tokens t
    JOIN public.sessions s ON s.id=t.session_id WHERE s.user_id=$1`, [user.id])).rows[0];
  assert.equal(stored.token_hash, hash(cookie(response).split('=')[1]));
  assert.equal((await login(app, user.email, 'wrong password')).statusCode, 401);
  assert.equal((await login(app, 'missing@example.com', 'wrong password')).statusCode, 401);
}

async function policyChecks(database, app, encoded) {
  for (const [name, options, expected] of [
    ['unverified', { verified: false }, 'EMAIL_VERIFICATION_REQUIRED'], ['staff', { role: 'staff' }, 'MFA_REQUIRED'],
    ['admin', { role: 'admin' }, 'MFA_REQUIRED'], ['mfa', { mfa: true }, 'MFA_REQUIRED']
  ]) {
    const user = await seed(database, encoded, name, options);
    const response = await login(app, user.email);
    assert.equal(response.statusCode, 403);
    assert.equal(response.json().error.code, expected);
    assert.equal(response.headers['set-cookie'], undefined);
    assert.equal((await database.query('SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1', [user.id])).rows[0].n, 0);
  }
}

async function rotationChecks(database, app, encoded) {
  const user = await seed(database, encoded, 'rotation');
  const initial = await login(app, user.email);
  const previous = cookie(initial);
  const before = (await database.query('SELECT expires_at,password_verified_at FROM public.sessions WHERE user_id=$1', [user.id])).rows[0];
  const next = await refresh(app, previous);
  assert.equal(next.statusCode, 200);
  assert.notEqual(cookie(next), previous);
  const after = (await database.query('SELECT expires_at,password_verified_at FROM public.sessions WHERE user_id=$1', [user.id])).rows[0];
  assert.equal(after.expires_at.getTime(), before.expires_at.getTime());
  assert.equal(after.password_verified_at.getTime(), before.password_verified_at.getTime());
  const replay = await refresh(app, previous);
  assert.equal(replay.statusCode, 401);
  assert.equal(replay.json().error.code, 'REFRESH_REPLAY');
  assert.match(replay.headers['set-cookie'], /Max-Age=0/);
  assert.equal((await me(app, access(initial))).statusCode, 401);
  assert.equal((await me(app, access(next))).statusCode, 401);
  assert.equal((await refresh(app, cookie(next))).statusCode, 401);
}

async function concurrentRefresh(database, app, encoded) {
  const user = await seed(database, encoded, 'concurrent');
  const initial = await login(app, user.email);
  const results = await Promise.all([refresh(app, cookie(initial)), refresh(app, cookie(initial))]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 401]);
  assert.equal((await me(app, access(results.find(r => r.statusCode === 200)))).statusCode, 401);
  const live = await database.query(`SELECT count(*)::int AS n FROM public.refresh_tokens t JOIN public.sessions s ON s.id=t.session_id
    WHERE s.user_id=$1 AND t.used_at IS NULL AND t.revoked_at IS NULL`, [user.id]);
  assert.equal(live.rows[0].n, 0);
}

async function logoutChecks(database, app, encoded) {
  const user = await seed(database, encoded, 'logout');
  const initial = await login(app, user.email);
  const reject = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie: cookie(initial) }, payload: {} });
  assert.equal(reject.statusCode, 403);
  assert.equal((await me(app, access(initial))).statusCode, 200);
  for (let index = 0; index < 2; index++) {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/logout',
      headers: { ...browserHeaders, cookie: cookie(initial), authorization: 'Bearer invalid' }, payload: {} });
    assert.equal(response.statusCode, 204);
    assert.match(response.headers['set-cookie'], /Max-Age=0/);
  }
  assert.equal((await me(app, access(initial))).statusCode, 401);
}

async function logoutAllChecks(database, app, encoded) {
  const a = await seed(database, encoded, 'owner-a');
  const b = await seed(database, encoded, 'owner-b');
  const a1 = await login(app, a.email);
  const a2 = await login(app, a.email);
  const b1 = await login(app, b.email);
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/logout-all', headers: bearer(access(a1)), payload: {} });
  assert.equal(response.statusCode, 204);
  assert.equal((await me(app, access(a1))).statusCode, 401);
  assert.equal((await me(app, access(a2))).statusCode, 401);
  assert.equal((await me(app, access(b1))).statusCode, 200);
}

async function identityChangeChecks(database, app, encoded) {
  const user = await seed(database, encoded, 'changed-role');
  const initial = await login(app, user.email);
  await database.query("UPDATE public.users SET role='staff' WHERE id=$1", [user.id]);
  await database.query("UPDATE public.users SET role='customer' WHERE id=$1", [user.id]);
  assert.equal((await me(app, access(initial))).statusCode, 401);
  const next = await login(app, user.email);
  await database.query("UPDATE public.users SET status='suspended' WHERE id=$1", [user.id]);
  await database.query("UPDATE public.users SET status='active' WHERE id=$1", [user.id]);
  assert.equal((await me(app, access(next))).statusCode, 401);
}

async function expiredSession(database, app, encoded) {
  const user = await seed(database, encoded, 'expired-session');
  const sid = randomUUID();
  const raw = 'A'.repeat(43);
  await database.query(`INSERT INTO public.sessions(id,user_id,auth_role,created_at,expires_at)
    VALUES($1,$2,'customer',clock_timestamp()-interval '8 days',clock_timestamp()-interval '1 day')`, [sid, user.id]);
  await database.query(`INSERT INTO public.refresh_tokens(id,session_id,token_hash,created_at,expires_at)
    SELECT $1,id,$3,created_at,expires_at FROM public.sessions WHERE id=$2`, [randomUUID(), sid, hash(raw)]);
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({ sid }).setProtectedHeader({ alg: 'RS256', typ: 'ecards-access+jwt', kid: authSettings.kid })
    .setIssuer(authSettings.issuer).setAudience(authSettings.audience).setSubject(user.id).setJti(randomUUID())
    .setIssuedAt(now).setExpirationTime(now + 600).sign(authSettings.privateKey);
  assert.equal((await me(app, token)).statusCode, 401);
  assert.equal((await refresh(app, `ecards_refresh=${raw}`)).statusCode, 401);
}

async function mfaPasswordChanges(database, app, encoded) {
  const user = await seed(database, encoded, 'changed-credentials');
  const first = await login(app, user.email);
  await database.query('UPDATE public.users SET mfa_enabled=true WHERE id=$1', [user.id]);
  await database.query('UPDATE public.users SET mfa_enabled=false WHERE id=$1', [user.id]);
  assert.equal((await me(app, access(first))).statusCode, 401);
  const next = await login(app, user.email);
  await database.query("UPDATE public.users SET password_hash='changed-for-test' WHERE id=$1", [user.id]);
  await database.query('UPDATE public.users SET password_hash=$2 WHERE id=$1', [user.id, encoded]);
  assert.equal((await me(app, access(next))).statusCode, 401);
}

test('customer JWT sessions rotate revoke and enforce browser and identity policy', { timeout: 60000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const app = buildApp({ config: { ...config, auth: authSettings }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const encoded = await hashPassword(password);
  await t.test('login token privacy and database-backed identity', () => loginChecks(database, app, encoded));
  await t.test('unverified and privileged accounts cannot get password-only sessions', () => policyChecks(database, app, encoded));
  await t.test('rotation preserves absolute expiry; replay commits family revocation', () => rotationChecks(database, app, encoded));
  await t.test('concurrent refresh never leaves a surviving replayed session', () => concurrentRefresh(database, app, encoded));
  await t.test('logout is CSRF protected and works without a valid access token', () => logoutChecks(database, app, encoded));
  await t.test('logout-all revokes only the authenticated owner', () => logoutAllChecks(database, app, encoded));
  await t.test('role/status reversal never revives an old token', () => identityChangeChecks(database, app, encoded));
  await t.test('expired database sessions cannot use JWT or refresh', () => expiredSession(database, app, encoded));
  await t.test('password and MFA reversal cannot revive an old token', () => mfaPasswordChanges(database, app, encoded));
});
