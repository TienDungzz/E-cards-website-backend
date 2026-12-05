import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from '../../utils/auth/passwords.mjs';
import { hashToken } from '../../utils/auth/tokens.mjs';
import { SessionError } from '../../utils/auth/errors.mjs';
import { sealPayload } from '../../utils/email-payload.mjs';

function resetProof(user, settings) {
  const token = randomBytes(32).toString('base64url'), tokenId = randomUUID(), intentId = randomUUID();
  return { tokenId, intentId, tokenHash: hashToken(token),
    ciphertext: sealPayload({ to: user.email, token }, settings.payloadKey, `email:${intentId}:${user.id}:reset_password`) };
}

export function passwordResetService(repository, settings) {
  return {
    async request(email) {
      if (!settings?.enabled) throw Object.assign(new Error('Email unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      await repository.request(email.trim().toLowerCase(), user => resetProof(user, settings));
    },
    async reset(token, password) {
      const hash = hashToken(token), target = await repository.findTarget(hash);
      if (!target) throw new SessionError('AUTH_TOKEN_INVALID', 400);
      const encoded = await hashPassword(password);
      if (!await repository.reset(target.user_id, hash, encoded)) throw new SessionError('AUTH_TOKEN_INVALID', 400);
    }
  };
}
