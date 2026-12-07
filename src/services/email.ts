import type { Database } from '../types.js';
import type { EmailSettings, EmailGateway, DeliveryResult } from '../types/email.js';
import { emailMessage } from './email-message.js';
import { claimDelivery, finishDelivery } from '../repositories/email.js';
export { expireEmailPayloads } from '../repositories/email.js';

export async function deliverEmail(database: Database, id: string, settings: EmailSettings, gateway: EmailGateway) {
  if (!settings.enabled) throw new Error('Email is disabled.');
  const intent = await claimDelivery(database, id);
  if (!intent) return;
  let result: DeliveryResult;
  try {
    result = await gateway.send(emailMessage(intent, settings));
    if (!['accepted', 'rejected', 'unknown', 'retry'].includes(result?.status)) result = { status: 'unknown' };
  } catch { result = { status: 'unknown' }; }
  await finishDelivery(database, intent, result);
}
