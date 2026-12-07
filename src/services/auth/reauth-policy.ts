import type { ReauthIntent, ReauthBinding } from '../../types/reauth.js';
import type { UserRow } from '../../types/auth.js';
import { createHmac } from 'node:crypto';
import { SessionError } from '../../utils/auth/errors.js';

export function bindingKeyId(secret: string) {
  return createHmac('sha256', secret).update('ecards:reauth:key-id:v1').digest('hex');
}

export function reauthBinding(intent: ReauthIntent, version: string, secret: string): ReauthBinding {
  const payload = intent.action === 'mfa.credentials.add' ? { label: intent.payload.label.trim() }
    : intent.action === 'account.password.change' ? { password: intent.payload.password } : {};
  const canonical = JSON.stringify({ action: intent.action, resource_id: intent.resource_id, version, payload });
  return { action: intent.action, resource_id: intent.resource_id, identity_version: version, binding_key_id: bindingKeyId(secret),
    payload_hash: createHmac('sha256', secret).update('ecards:reauth:payload:v1\0').update(canonical).digest('hex') };
}

export function reauthMethod(user: UserRow, intent: ReauthIntent) {
  if (user.mfa_enabled || user.role !== 'customer') return 'webauthn';
  if (intent.action !== 'account.password.change') throw new SessionError('MFA_REQUIRED', 403);
  return 'password';
}
