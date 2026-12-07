import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { test } from 'node:test';
import { reauthBinding, bindingKeyId, reauthMethod } from '../dist/services/auth/reauth-policy.js';
import { loadConfig } from '../dist/config/index.js';

test('reauth HMAC binds canonical payload action resource version and secret without exposing password digest', () => {
  const secret = randomBytes(32).toString('hex'), resource = randomUUID();
  const base = { action: 'account.password.change', resource_id: resource, payload: { password: 'correct horse battery staple' } };
  const binding = reauthBinding(base, '1', secret);
  assert.deepEqual(reauthBinding({ payload: base.payload, resource_id: resource, action: base.action }, '1', secret), binding);
  for (const [input, version, key] of [[{ ...base, payload: { password: base.payload.password + ' ' } }, '1', secret],
    [{ ...base, resource_id: randomUUID() }, '1', secret], [base, '2', secret], [base, '1', secret + 'x']]) {
    assert.notEqual(reauthBinding(input, version, key).payload_hash, binding.payload_hash);
  }
  assert.notEqual(binding.payload_hash, createHash('sha256').update(base.payload.password).digest('hex'));
  assert.equal(binding.binding_key_id, bindingKeyId(secret));
  const add = { action: 'mfa.credentials.add', resource_id: resource, payload: { label: ' Backup ' } };
  assert.equal(reauthBinding(add, '1', secret).payload_hash, reauthBinding({ ...add, payload: { label: 'Backup' } }, '1', secret).payload_hash);
});

test('reauth method is controlled by live role and MFA; browser password cannot replace WebAuthn', () => {
  const action = { action: 'account.password.change' };
  assert.equal(reauthMethod({ role: 'customer', mfa_enabled: false }, action), 'password');
  for (const role of ['customer', 'staff', 'admin']) assert.equal(reauthMethod({ role, mfa_enabled: true }, action), 'webauthn');
  assert.equal(reauthMethod({ role: 'admin', mfa_enabled: false }, action), 'webauthn');
  assert.throws(() => reauthMethod({ role: 'customer', mfa_enabled: false }, { action: 'mfa.credentials.add' }));
});

test('reauth secret is optional until configured and rejects short or conflicting values', () => {
  assert.equal(loadConfig({ APP_ENV: 'test' }).reauthBindingSecret, undefined);
  assert.throws(() => loadConfig({ APP_ENV: 'test', REAUTH_BINDING_SECRET: 'short' }));
  const key = randomBytes(32).toString('hex');
  assert.equal(loadConfig({ APP_ENV: 'test', REAUTH_BINDING_SECRET: key }).reauthBindingSecret, key);
  assert.throws(() => loadConfig({ APP_ENV: 'test', REAUTH_BINDING_SECRET: key, REAUTH_BINDING_SECRET_FILE: 'missing-file' }));
});
