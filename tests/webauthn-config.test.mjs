import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webauthnSettings } from '../src/modules/auth/webauthn-config.mjs';

test('WebAuthn uses an explicit RP and only matching trusted origins', () => {
  assert.equal(webauthnSettings({}, ['http://localhost:5173']).enabled, false);
  const config = webauthnSettings({ WEBAUTHN_RP_ID: 'localhost' }, ['http://localhost:5173', 'http://127.0.0.1:5173']);
  assert.deepEqual(config.origins, ['http://localhost:5173']);
  assert.throws(() => webauthnSettings({ WEBAUTHN_RP_ID: 'https://evil.example' }, ['http://localhost:5173']));
  assert.throws(() => webauthnSettings({ WEBAUTHN_RP_ID: 'evil.example' }, ['http://localhost:5173']));
});
