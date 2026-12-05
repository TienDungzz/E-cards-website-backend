import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from '../../utils/auth/passwords.mjs';
import { sealPayload } from '../../utils/email-payload.mjs';

export function authService(repository, settings) {
  return {
    async register({ email, password, display_name: displayName }) {
      if (!settings?.enabled) throw Object.assign(new Error('Email unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      const userId = randomUUID();
      const intentId = randomUUID();
      const token = randomBytes(32).toString('base64url');
      const normalizedEmail = email.trim().toLowerCase();
      await repository.register({ userId, intentId, tokenId: randomUUID(), email: normalizedEmail,
        displayName: displayName?.trim() || null, passwordHash: await hashPassword(password),
        tokenHash: createHash('sha256').update(token).digest('hex'),
        ciphertext: sealPayload({ to: normalizedEmail, token }, settings.payloadKey, `email:${intentId}:${userId}:verify_email`) });
      return { status: 'verification_pending' };
    },
    async verifyEmail(token) {
      const valid = await repository.verifyEmail(createHash('sha256').update(token).digest('hex'));
      if (!valid) throw Object.assign(new Error('Invalid token.'), { code: 'AUTH_TOKEN_INVALID' });
    }
  };
}
