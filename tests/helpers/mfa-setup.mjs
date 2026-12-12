import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { virtualPasskey } from './virtual-passkey.mjs';
import { authSettings } from './auth-settings.mjs';
import { webauthnSettings } from '../../dist/config/webauthn.js';
import { buildApp } from '../../dist/app.js';
import { migrate, readMigrations } from '../../dist/infrastructure/migrations.js';
import { hashPassword } from '../../dist/utils/auth/passwords.js';
import { provisionMfaSetup } from '../../dist/services/auth/mfa/operations.js';
import { fixture } from '../integration/postgres.test.mjs';

export const password = 'correct horse battery staple';
export const origin = 'http://localhost:5173';
export const post = (ctx, url, payload, token, headers = {}) => ctx.app.inject({ method: 'POST', url,
  headers: { origin, 'x-csrf-protection': '1', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, payload });
export const auth = (ctx, path, payload, token, headers) => post(ctx, '/api/v1/auth/' + path, payload, token, headers);
export const support = (ctx, target, path, payload, token, headers) => post(ctx, `/api/v1/admin/users/${target.id}/mfa-${path}`, payload, token, headers);

export async function setupFixture(t) {
  const isolated = await fixture(t);
  const database = isolated.database, config = { ...isolated.config, reauthBindingSecret: randomBytes(32).toString('hex') };
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const settings = { ...authSettings, webauthn: webauthnSettings({ WEBAUTHN_RP_ID: 'localhost' }, authSettings.origins) };
  const email = { enabled: true, provider: 'sendgrid', apiKey: 'test-only', payloadKey: randomBytes(32).toString('base64'),
    from: 'test@example.test', actionOrigin: origin };
  const app = buildApp({ config: { ...config, auth: settings, email }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  return { database, config, app, settings, email, encoded: await hashPassword(password) };
}

export async function seed(ctx, role = 'customer', enrolled = false) {
  const id = randomUUID(), email = `${id}@example.test`, key = enrolled ? virtualPasskey() : undefined;
  await ctx.database.query(`INSERT INTO public.users(id,email,password_hash,role,mfa_enabled,email_verified_at)
    VALUES($1,$2,$3,$4,$5,clock_timestamp())`, [id, email, ctx.encoded, role, enrolled]);
  if (key) await ctx.database.query(`INSERT INTO public.webauthn_credentials(id,user_id,credential_id,public_key,rp_id,label,device_type)
    VALUES($1,$2,$3,$4,'localhost','test passkey','singleDevice')`, [randomUUID(), id, key.id, key.publicKey]);
  return { id, email, key, counter: 0 };
}

export async function login(ctx, user) {
  let result = await auth(ctx, 'login', { email: user.email, password });
  if (user.key) {
    assert.equal(result.statusCode, 202, result.body);
    const pending = result.json().data;
    result = await auth(ctx, 'mfa/login-verifications', { challenge_id: pending.challenge_id, login_token: pending.login_token,
      response: user.key.assertion(pending.public_key.challenge, { counter: ++user.counter }) });
  }
  assert.equal(result.statusCode, 200, result.body);
  return { ...user, token: result.json().data.access_token, cookie: result.headers['set-cookie'].split(';')[0] };
}

export const operationsInput = (user, purpose = 'bootstrap') => ({ user_id: user.id, purpose, operator_reference: 'ops-verified',
  ticket: 'OPS-123', reason: purpose === 'bootstrap' ? 'initial_admin' : 'lost_device', origin });
export const issueOperations = (ctx, user, purpose, persist) => provisionMfaSetup(ctx.database, operationsInput(user, purpose), ctx.settings.webauthn, ctx.email, persist);
export const setupOptions = (ctx, cap, extra = {}) => auth(ctx, 'mfa/setup/registration-options', { ...capability(cap), password, ...extra });
export const capability = value => ({ request_id: value.request_id, setup_token: value.setup_token });
export const setupFinish = (ctx, cap, pending, response) => auth(ctx, 'mfa/setup/registration-verifications', {
  ...capability(cap), challenge_id: pending.challenge_id, enrollment_token: pending.enrollment_token, response
});
export const resetInput = { ticket: 'SUPPORT-123', reason: 'lost_device' };

export async function resetOptions(ctx, actor, target, input = resetInput) {
  const result = await support(ctx, target, 'recovery-options', input, actor.token);
  assert.equal(result.statusCode, 200, result.body);
  return result.json().data;
}

export async function reset(ctx, actor, target, input = resetInput) {
  const pending = await resetOptions(ctx, actor, target, input);
  const response = actor.key.assertion(pending.public_key.challenge, { counter: ++actor.counter });
  const result = await support(ctx, target, 'recoveries', { ...input, challenge_id: pending.challenge_id, reset_token: pending.reset_token, response }, actor.token);
  assert.equal(result.statusCode, 201, result.body);
  return result.json().data;
}
