import { jwtCodec } from '../../utils/auth/jwt.mjs';
import { SessionError } from '../../utils/auth/errors.mjs';
import { refreshMaterial, tokenResponse, hashToken } from '../../utils/auth/tokens.mjs';

export function refreshService(repository, settings) {
  const codec = settings.enabled ? jwtCodec(settings) : undefined;
  return {
    async refresh(token) {
      if (!token) throw new SessionError();
      const material = refreshMaterial();
      return tokenResponse(codec, await repository.rotate({ ...material, oldHash: hashToken(token) }), material);
    },
    async logout(token) { if (token) await repository.logout(hashToken(token)); },
    async logoutAll(identity) { await repository.logoutAll(identity.sub, identity.sid); }
  };
}
