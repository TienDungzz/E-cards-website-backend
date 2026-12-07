import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { parseOperationsSetup } from '../dist/validation/auth/mfa-operations.js';
import { assertResetPolicy, resetPayloadHash } from '../dist/services/auth/mfa/setup-policy.js';
import { authOrigins } from '../dist/config/auth.js';
import { buildApp } from '../dist/app.js';
import { loadConfig } from '../dist/config/index.js';
import { authSettings } from './helpers/auth-settings.mjs';

test('operations bootstrap validates fixed purpose, identity and ticket without accepting role or secret fields', () => {
  const input = { user_id: randomUUID(), purpose: 'bootstrap', operator_reference: 'ops-verified', ticket: 'TICKET-123', reason: 'initial_admin', origin: 'http://localhost:5173' };
  assert.deepEqual(parseOperationsSetup(input), input);
  for (const invalid of [null, {}, { ...input, role: 'admin' }, { ...input, setup_token: 'secret' }, { ...input, user_id: 'invalid' },
    { ...input, purpose: 'recovery' }, { ...input, operator_reference: 'operator@example.test' }, { ...input, ticket: 'https://untrusted.example' }]) {
    assert.throws(() => parseOperationsSetup(invalid));
  }
  assert.throws(() => authOrigins({ AUTH_ALLOWED_ORIGINS: 'http://remote.example' }, 'local'));
  assert.deepEqual(authOrigins({ AUTH_ALLOWED_ORIGINS: 'http://localhost:5173' }, 'local'), ['http://localhost:5173']);
});

test('support reset cannot approve self or escalate staff through an admin recovery; payload binding covers target and ticket', () => {
  const staff = { id: randomUUID(), role: 'staff' }, admin = { id: randomUUID(), role: 'admin' };
  const target = { id: randomUUID(), role: 'customer', status: 'active', email_verified_at: new Date(), mfa_enabled: true };
  assert.doesNotThrow(() => assertResetPolicy(staff, target));
  assert.doesNotThrow(() => assertResetPolicy(admin, { ...target, role: 'admin' }));
  for (const [actor, user] of [[staff, { ...target, id: staff.id }], [staff, { ...target, role: 'admin' }],
    [{ ...staff, role: 'customer' }, target], [admin, { ...target, status: 'suspended' }], [admin, { ...target, mfa_enabled: false }]]) {
    assert.throws(() => assertResetPolicy(actor, user));
  }
  const input = { ticket: 'TICKET-123', reason: 'lost_device' }, hash = resetPayloadHash(target.id, input);
  assert.notEqual(hash, resetPayloadHash(admin.id, input));
  assert.notEqual(hash, resetPayloadHash(target.id, { ...input, ticket: 'TICKET-124' }));
  assert.notEqual(hash, resetPayloadHash(target.id, { ...input, reason: 'device_replacement' }));
});

test('limited setup endpoints validate payloads and fail closed when database or rate store is unavailable', async t => {
  const app = buildApp({ config: { ...loadConfig({ APP_ENV: 'test' }), auth: authSettings }, logger: false });
  t.after(() => app.close());
  const headers = { origin: 'http://localhost:5173', 'x-csrf-protection': '1' };
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/mfa/setup/status', headers,
    payload: { request_id: randomUUID(), setup_token: 'A'.repeat(43) } });
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().data, undefined);
});
