import type { UserRow } from '../../types/auth.js';
import type { EmailSettings, EnabledEmail } from '../../types/email.js';
import type { passwordResetRepository } from '../../repositories/auth/password-reset.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from '../../utils/auth/passwords.js';
import { hashToken } from '../../utils/auth/tokens.js';
import { SessionError } from '../../utils/auth/errors.js';
import { sealPayload } from '../../utils/email-payload.js';
import { securityNotice } from '../security-notification.js';

function resetProof(user: UserRow, settings: EnabledEmail) {
  const token = randomBytes(32).toString('base64url'), tokenId = randomUUID(), intentId = randomUUID();
  return { tokenId, intentId, tokenHash: hashToken(token),
    ciphertext: sealPayload({ to: user.email, token }, settings.payloadKey, `email:${intentId}:${user.id}:reset_password`) };
}

export function passwordResetService(repository: ReturnType<typeof passwordResetRepository>, settings: EmailSettings) {
  return {
    async request(email: string) {
      if (!settings?.enabled) throw Object.assign(new Error('Email unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      await repository.request(email.trim().toLowerCase(), user => resetProof(user, settings));
    },
    async reset(token: string, password: string) {
      const hash = hashToken(token), target = await repository.findTarget(hash);
      if (!target) throw new SessionError('AUTH_TOKEN_INVALID', 400);
      const encoded = await hashPassword(password);
      if (!await repository.reset(target.user_id, hash, encoded, securityNotice(settings))) throw new SessionError('AUTH_TOKEN_INVALID', 400);
    }
  };
}
