import type { AuthSettings, LoginInput, UserRow } from '../../types/auth.js';
import type { sessionRepository } from '../../repositories/auth/sessions.js';
import type { beginMfa as beginMfaLogin } from './mfa/login.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { verifyPassword } from '../../utils/auth/passwords.js';
import { SessionError } from '../../utils/auth/errors.js';
import { jwtCodec } from '../../utils/auth/jwt.js';
import { refreshMaterial, tokenResponse, projectUser } from '../../utils/auth/tokens.js';

const dummyHash = `scrypt:1:131072:8:1:${randomBytes(16).toString('base64url')}:${randomBytes(64).toString('base64url')}`;
export function sessionService(repository: ReturnType<typeof sessionRepository>, settings: AuthSettings, beginMfa?: (user: UserRow, origin: string | undefined) => ReturnType<typeof beginMfaLogin>) {
  const codec = settings.enabled ? jwtCodec(settings) : undefined;
  return {
    async login({ email, password }: LoginInput, origin: string | undefined) {
      const user = await repository.findUser(email.trim().toLowerCase());
      const matches = await verifyPassword(password, user?.password_hash || dummyHash);
      if (!user || !matches || user.status !== 'active') throw new SessionError('INVALID_CREDENTIALS');
      if (user.mfa_state !== 'active') throw new SessionError('MFA_SETUP_REQUIRED', 403);
      if (!user.email_verified_at) throw new SessionError('EMAIL_VERIFICATION_REQUIRED', 403);
      if (user.role !== 'customer' || user.mfa_enabled) {
        if (beginMfa) return beginMfa(user, origin);
        throw new SessionError('MFA_REQUIRED', 403);
      }
      const material = refreshMaterial();
      const state = await repository.create({ ...material, userId: user.id, sessionId: randomUUID(), passwordHash: user.password_hash });
      return tokenResponse(codec, state, material);
    },
    async authenticate(header: unknown) {
      if (!codec) throw new SessionError();
      if (typeof header !== 'string' || !/^Bearer [^\s]+$/.test(header)) throw new SessionError('INVALID_ACCESS_TOKEN');
      const claims = await codec.verify(header.slice(7));
      const user = await repository.active(claims.sub, claims.sid);
      if (!user) throw new SessionError();
      return { sub: claims.sub, sid: claims.sid, user: projectUser(user), assurance: { mfa: Boolean(user.mfa_verified_at) } };
    }
  };
}
