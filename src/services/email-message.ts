import type { ClaimedIntent, EmailMessage, EnabledEmail } from '../types/email.js';
import { openPayload } from '../utils/email-payload.js';

export function emailMessage(intent: ClaimedIntent, settings: EnabledEmail): EmailMessage {
  const payload = openPayload(intent.payload_ciphertext || '', settings.payloadKey, `email:${intent.id}:${intent.user_id}:${intent.purpose}`);
  if (typeof payload !== 'object' || payload === null || !('to' in payload) || typeof payload.to !== 'string') throw new Error('Invalid payload.');
  if (['mfa_reset', 'mfa_setup_completed'].includes(intent.purpose)) {
    if (Object.keys(payload).join(',') !== 'to') throw new Error('Invalid notification payload.');
    return { id: intent.id, to: payload.to, subject: 'E-cards MFA security notice',
      text: intent.purpose === 'mfa_reset' ? 'MFA setup was authorized for your account. Previous sessions and passkeys were revoked. Contact support immediately if you did not request this.'
        : 'A new MFA passkey was registered for your account. Sign in again using MFA. Contact support immediately if you did not request this.' };
  }
  if (!['verify_email', 'reset_password'].includes(intent.purpose) || !('token' in payload) ||
    typeof payload.token !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(payload.token)) throw new Error('Invalid email purpose or token.');
  const reset = intent.purpose === 'reset_password';
  const link = `${settings.actionOrigin}/auth/${reset ? 'reset-password' : 'verify-email'}#token=${payload.token}`;
  return { id: intent.id, to: payload.to, subject: reset ? 'Reset your E-cards password' : 'Verify your E-cards email',
    text: `This link expires 30 minutes after the request: ${link}` };
}
