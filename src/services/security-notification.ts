import type { EmailSettings, PrepareSecurityNotice } from '../types/email.js';
import { randomUUID } from 'node:crypto';
import { sealPayload } from '../utils/email-payload.js';

export function securityNotice(settings: EmailSettings): PrepareSecurityNotice {
  return (user, purpose) => {
    if (!settings.enabled) return undefined;
    const id = randomUUID();
    return { id, userId: user.id, purpose,
      ciphertext: sealPayload({ to: user.email }, settings.payloadKey, `email:${id}:${user.id}:${purpose}`) };
  };
}
