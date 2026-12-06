import type { Database } from '../types.js';
import type { EmailSettings, EmailGateway, DeliveryResult } from '../types/email.js';
import { openPayload } from '../utils/email-payload.js';
import { claimDelivery, finishDelivery } from '../repositories/email.js';
export { expireEmailPayloads } from '../repositories/email.js';

export async function deliverEmail(database: Database, id: string, settings: EmailSettings, gateway: EmailGateway) {
  if (!settings.enabled) throw new Error('Email is disabled.');
  const intent = await claimDelivery(database, id);
  if (!intent) return;
  let result: DeliveryResult;
  try {
    if (!['verify_email', 'reset_password'].includes(intent.purpose)) throw new Error('Invalid email purpose.');
    const payload = openPayload(intent.payload_ciphertext || '', settings.payloadKey, `email:${intent.id}:${intent.user_id}:${intent.purpose}`);
    if (typeof payload !== 'object' || payload === null || !('token' in payload) || typeof payload.token !== 'string' ||
      !/^[a-zA-Z0-9_-]{43}$/.test(payload.token) || !('to' in payload) || typeof payload.to !== 'string') throw new Error('Invalid payload.');
    const reset = intent.purpose === 'reset_password';
    const link = `${settings.actionOrigin}/auth/${reset ? 'reset-password' : 'verify-email'}#token=${payload.token}`;
    result = await gateway.send({ id: intent.id, to: payload.to, subject: reset ? 'Reset your E-cards password' : 'Verify your E-cards email',
      text: `This link expires 30 minutes after the request: ${link}` });
    if (!['accepted', 'rejected', 'unknown', 'retry'].includes(result?.status)) result = { status: 'unknown' };
  } catch { result = { status: 'unknown' }; }
  await finishDelivery(database, intent, result);
}
