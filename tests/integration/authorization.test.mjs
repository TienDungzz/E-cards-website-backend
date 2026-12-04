import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { SignJWT } from 'jose';
import { fixture } from './postgres.test.mjs';
import { authSettings } from '../helpers/auth-settings.mjs';
import { buildApp } from '../../src/app.mjs';
import { hashPassword } from '../../src/modules/auth/passwords.mjs';
import { migrate, readMigrations } from '../../src/infrastructure/migrations.mjs';

const password = 'correct horse battery staple';

function registerTestRoutes(app, database) {
  app.post('/test/admin/release', { preHandler: [async request => {
    request.identity = { user: { role: 'admin' }, assurance: { mfa: true } };
  }, app.authorization.capability('templates.release')] }, async () => ({ data: 'must not reach' }));
  app.post('/test/resources/:id', { preHandler: app.authorization.owner(async (request, actor) => {
    return (await database.query('SELECT * FROM public.authorization_test_resources WHERE id=$1 AND user_id=$2', [request.params.id, actor])).rows[0];
  }) }, async request => ({ data: { id: request.ownedResource.id } }));
}

async function account(database, app, encoded, email) {
  const id = randomUUID();
  await database.query(`INSERT INTO public.users(id,email,password_hash,email_verified_at)
    VALUES($1,$2,$3,clock_timestamp())`, [id, email, encoded]);
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
    headers: { origin: 'http://localhost:5173', 'x-csrf-protection': '1' }, payload: { email, password } });
  assert.equal(response.statusCode, 200);
  return { id, token: response.json().data.access_token };
}

async function ownershipChecks(database, app, a, b) {
  const id = randomUUID();
  await database.query('INSERT INTO public.authorization_test_resources VALUES($1,$2)', [id, a.id]);
  const request = (token, resource = id) => app.inject({ method: 'POST', url: `/test/resources/${resource}`,
    headers: { authorization: `Bearer ${token}` }, payload: { user_id: a.id, role: 'admin' } });
  assert.equal((await request(a.token)).statusCode, 200);
  assert.equal((await request(b.token)).statusCode, 404);
  const missing = await request(b.token, randomUUID());
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error.code, 'NOT_FOUND');
  assert.equal((await app.inject({ method: 'POST', url: `/test/resources/${id}`, payload: { user_id: a.id } })).statusCode, 401);
}

async function privilegeChecks(app, a) {
  const response = await app.inject({ method: 'POST', url: '/test/admin/release',
    headers: { authorization: `Bearer ${a.token}`, 'x-role': 'admin' }, payload: { role: 'admin', mfa: true } });
  assert.equal(response.statusCode, 403);
  assert.equal(response.json().error.code, 'FORBIDDEN');
  assert.equal((await app.inject({ method: 'POST', url: '/test/admin/release', payload: { role: 'admin' } })).statusCode, 401);
}

async function optionalChecks(database, app, a) {
  assert.equal((await app.inject('/api/v1/occasions')).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/v1/occasions', headers: { authorization: 'Bearer invalid' } })).statusCode, 401);
  assert.equal((await app.inject({ url: '/api/v1/occasions', headers: { authorization: `Bearer ${a.token}` } })).statusCode, 200);
  await database.query("UPDATE public.users SET status='suspended' WHERE id=$1", [a.id]);
  assert.equal((await app.inject({ url: '/api/v1/occasions', headers: { authorization: `Bearer ${a.token}` } })).statusCode, 401);
}

async function privilegedWithoutMfa(database, app) {
  const id = randomUUID(), sid = randomUUID();
  await database.query(`INSERT INTO public.users(id,email,password_hash,role,email_verified_at)
    VALUES($1,'fixture-admin@example.com','test-only','admin',clock_timestamp())`, [id]);
  await database.query(`INSERT INTO public.sessions(id,user_id,auth_role,expires_at)
    VALUES($1,$2,'admin',clock_timestamp()+interval '1 day')`, [sid, id]);
  const token = await new SignJWT({ sid }).setProtectedHeader({ alg: 'RS256', typ: 'ecards-access+jwt', kid: authSettings.kid })
    .setSubject(id).setJti(randomUUID()).setIssuer(authSettings.issuer).setAudience(authSettings.audience)
    .setIssuedAt().setExpirationTime('10m').sign(authSettings.privateKey);
  assert.equal((await app.inject({ method: 'POST', url: '/test/admin/release', headers: { authorization: `Bearer ${token}` } })).statusCode, 401);
}

test('shared authorization binds ownership and capabilities to current database identity', { timeout: 45000 }, async t => {
  const { config, database } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  await database.query('CREATE TABLE public.authorization_test_resources(id uuid PRIMARY KEY,user_id uuid REFERENCES public.users(id))');
  const app = buildApp({ config: { ...config, auth: authSettings }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  registerTestRoutes(app, database);
  const encoded = await hashPassword(password);
  const a = await account(database, app, encoded, 'authz-a@example.com');
  const b = await account(database, app, encoded, 'authz-b@example.com');
  await t.test('user B cannot act as A using body owner ID or role', () => ownershipChecks(database, app, a, b));
  await t.test('request identity header and body cannot escalate a customer', () => privilegeChecks(app, a));
  await t.test('public catalogs reject invalid and revoked optional JWTs', () => optionalChecks(database, app, a));
  await t.test('signed admin claims without a valid MFA session never authorize', () => privilegedWithoutMfa(database, app));
});
