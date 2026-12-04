import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { SessionError } from './session-errors.mjs';

export const uuidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function jwtCodec(settings) {
  return {
    async sign(userId, sessionId, expiresAt) {
      const now = Math.floor(Date.now() / 1000);
      const expires = Math.min(now + 600, Math.floor(new Date(expiresAt).getTime() / 1000));
      if (expires <= now) throw new SessionError();
      const token = await new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'RS256', typ: 'ecards-access+jwt', kid: settings.kid })
        .setSubject(userId).setJti(randomUUID()).setIssuer(settings.issuer).setAudience(settings.audience)
        .setIssuedAt(now).setExpirationTime(expires).sign(settings.privateKey);
      return { access_token: token, token_type: 'Bearer', expires_in: expires - now };
    },
    async verify(token) {
      try {
        if (typeof token !== 'string' || token.length > 4096) throw new Error();
        const { payload, protectedHeader } = await jwtVerify(token, settings.publicKey, {
          algorithms: ['RS256'], issuer: settings.issuer, audience: settings.audience, typ: 'ecards-access+jwt', maxTokenAge: '10m',
          requiredClaims: ['sub', 'sid', 'jti', 'iss', 'aud', 'iat', 'exp'], clockTolerance: 0
        });
        if (protectedHeader.kid !== settings.kid || ['jku', 'jwk', 'x5u', 'x5c', 'crit'].some(key => key in protectedHeader) ||
          ![payload.sub, payload.sid, payload.jti].every(value => typeof value === 'string' && uuidPattern.test(value)) ||
          !Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) || payload.iat > Math.floor(Date.now() / 1000) ||
          payload.exp <= payload.iat || payload.exp - payload.iat > 600) throw new Error();
        return payload;
      } catch { throw new SessionError('INVALID_ACCESS_TOKEN'); }
    }
  };
}
