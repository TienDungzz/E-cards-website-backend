import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { auth, post, origin, password } from './mfa-setup.mjs';
import { virtualPasskey } from './virtual-passkey.mjs';

export const nextPassword = 'a new correct horse battery staple';
export const intent = (user, action = 'account.password.change', payload = { password: nextPassword }, resource = user.id) => ({ action, resource_id: resource, payload });
export const me = (ctx, user) => ctx.app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${user.token}` } });
export const change = (ctx, user, grant, extra = {}, headers = {}) => post(ctx, '/api/v1/me/password', {
  password: nextPassword, version: grant.resource_version, ...extra
}, user.token, { 'x-reauth-token': grant.reauth_token, ...headers });

export async function begin(ctx, user, input = intent(user)) {
  const result = await auth(ctx, 'reauth/options', input, user.token);
  assert.equal(result.statusCode, 200, result.body);
  return result.json().data;
}

export function verify(ctx, user, pending, overrides = {}) {
  const proof = pending.method === 'webauthn' ? { response: user.key.assertion(pending.public_key.challenge, { counter: ++user.counter }) } : { password };
  return auth(ctx, 'reauth/verifications', { challenge_id: pending.challenge_id, challenge_token: pending.challenge_token, ...proof, ...overrides }, user.token);
}

export async function grant(ctx, user, input = intent(user)) {
  const result = await verify(ctx, user, await begin(ctx, user, input));
  assert.equal(result.statusCode, 200, result.body);
  return result.json().data;
}

export async function addExistingKey(ctx, user) {
  const id = randomUUID(), key = virtualPasskey();
  await ctx.database.query(`INSERT INTO public.webauthn_credentials(id,user_id,credential_id,public_key,rp_id,label,device_type)
    VALUES($1,$2,$3,$4,'localhost','backup','singleDevice')`, [id, user.id, key.id, key.publicKey]);
  return { id, key };
}

export async function credentialOptions(ctx, user, g, label = 'Backup passkey') {
  const result = await post(ctx, '/api/v1/me/mfa/credentials/registration-options', { label, version: g.resource_version }, user.token, { 'x-reauth-token': g.reauth_token });
  assert.equal(result.statusCode, 200, result.body);
  return result.json().data;
}

export const finish = (ctx, user, g, pending, response) => post(ctx, '/api/v1/me/mfa/credentials/registration-verifications', {
  challenge_id: pending.challenge_id, enrollment_token: pending.enrollment_token, response
}, user.token, { 'x-reauth-token': g.reauth_token });
export const revoke = (ctx, user, g, id, version = g.resource_version) => ctx.app.inject({ method: 'DELETE', url: `/api/v1/me/mfa/credentials/${id}`,
  headers: { origin, 'x-csrf-protection': '1', authorization: `Bearer ${user.token}`, 'x-reauth-token': g.reauth_token }, payload: { version } });
