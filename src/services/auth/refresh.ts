import type { AuthSettings, Identity } from '../../types/auth.js';
import type { refreshRepository } from '../../repositories/auth/refresh.js';
import { jwtCodec } from '../../utils/auth/jwt.js';
import { SessionError } from '../../utils/auth/errors.js';
import { refreshMaterial, tokenResponse, hashToken } from '../../utils/auth/tokens.js';

export function refreshService(repository: ReturnType<typeof refreshRepository>, settings: AuthSettings) {
  const codec = settings.enabled ? jwtCodec(settings) : undefined;
  return {
    async refresh(token: string | undefined) {
      if (!token) throw new SessionError();
      const material = refreshMaterial();
      return tokenResponse(codec, await repository.rotate({ ...material, oldHash: hashToken(token) }), material);
    },
    async logout(token: string | undefined) { if (token) await repository.logout(hashToken(token)); },
    async logoutAll(identity: Identity) { await repository.logoutAll(identity.sub, identity.sid); }
  };
}
