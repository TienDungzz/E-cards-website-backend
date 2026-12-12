import type { QueryClient } from '../types.js';
import type { UserRow } from '../types/auth.js';
import type { PrepareSecurityNotice, SecurityNotice } from '../types/email.js';
import { enqueueOutbox } from '../infrastructure/outbox.js';

export async function queueSecurityNotice(client: QueryClient, user: UserRow, purpose: SecurityNotice['purpose'], prepareNotice: PrepareSecurityNotice) {
  const notice = prepareNotice(user, purpose);
  if (!notice) return 'disabled';
  await client.query(`INSERT INTO public.email_delivery_intents(id,user_id,purpose,expires_at,payload_ciphertext)
    VALUES($1,$2,$3,clock_timestamp()+interval '24 hours',$4)`, [notice.id, notice.userId, notice.purpose, notice.ciphertext]);
  await enqueueOutbox(client, { type: 'email.send', aggregateId: notice.id, deduplicationKey: `email:${notice.id}` });
  return 'queued';
}
