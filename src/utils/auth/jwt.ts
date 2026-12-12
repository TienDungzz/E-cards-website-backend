import type { AuthSettings } from '../../types/auth.js';
import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { SessionError } from './errors.js';

export const uuidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function jwtCodec(settings: AuthSettings) {
  return {
    async sign(userId: string, sessionId: string, expiresAt: Date) {
      if (!settings.enabled) throw new SessionError();
      const now = Math.floor(Date.now() / 1000);
      const expires = Math.min(now + 600, Math.floor(new Date(expiresAt).getTime() / 1000));
      if (expires <= now) throw new SessionError();
      const token = await new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'RS256', typ: 'ecards-access+jwt', kid: settings.kid })
        .setSubject(userId).setJti(randomUUID()).setIssuer(settings.issuer).setAudience(settings.audience)
        .setIssuedAt(now).setExpirationTime(expires).sign(settings.privateKey);
      return { access_token: token, token_type: 'Bearer', expires_in: expires - now };
    },
    async verify(token: unknown) {
      try {
        if (!settings.enabled || typeof token !== 'string' || token.length > 4096) throw new Error();
        const { payload, protectedHeader } = await jwtVerify(token, settings.publicKey, {
          algorithms: ['RS256'], issuer: settings.issuer, audience: settings.audience, typ: 'ecards-access+jwt', maxTokenAge: '10m',
          requiredClaims: ['sub', 'sid', 'jti', 'iss', 'aud', 'iat', 'exp'], clockTolerance: 0
        });
        const { sub, sid, jti, iat, exp } = payload;
        if (protectedHeader.kid !== settings.kid || ['jku', 'jwk', 'x5u', 'x5c', 'crit'].some(key => key in protectedHeader) ||
          typeof sub !== 'string' || !uuidPattern.test(sub) || typeof sid !== 'string' || !uuidPattern.test(sid) ||
          typeof jti !== 'string' || !uuidPattern.test(jti) ||
          typeof iat !== 'number' || typeof exp !== 'number' || !Number.isInteger(iat) || !Number.isInteger(exp) || iat > Math.floor(Date.now() / 1000) ||
          exp <= iat || exp - iat > 600) throw new Error();
        return { ...payload, sub, sid, jti, iat, exp };
      } catch { throw new SessionError('INVALID_ACCESS_TOKEN'); }
    }
  };
}
