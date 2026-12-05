import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { verifyPassword } from './passwords.mjs';
import { SessionError } from './session-errors.mjs';
import { jwtCodec } from './jwt.mjs';

const dummyHash = `scrypt:1:131072:8:1:${randomBytes(16).toString('base64url')}:${randomBytes(64).toString('base64url')}`;
export const hashToken = value => createHash('sha256').update(value).digest('hex');
export const projectUser = user => ({ id: user.id, email: user.email, display_name: user.display_name,
  role: user.role, email_verified_at: new Date(user.email_verified_at).toISOString() });

export function refreshMaterial() {
  const raw = randomBytes(32).toString('base64url');
  return { raw, refreshId: randomUUID(), refreshHash: hashToken(raw) };
}

export async function tokenResponse(codec, state, material) {
  if (state.error) throw new SessionError(state.error);
  return { data: { ...await codec.sign(state.user.id, state.sessionId, state.expiresAt), user: projectUser(state.user) },
    refreshToken: material.raw, expiresAt: state.expiresAt };
}

export function sessionService(repository, settings, beginMfa) {
  const codec = settings.enabled ? jwtCodec(settings) : undefined;
  return {
    async login({ email, password }, origin) {
      const user = await repository.findUser(email.trim().toLowerCase());
      const matches = await verifyPassword(password, user?.password_hash || dummyHash);
      if (!user || !matches || user.status !== 'active') throw new SessionError('INVALID_CREDENTIALS');
      if (!user.email_verified_at) throw new SessionError('EMAIL_VERIFICATION_REQUIRED', 403);
      if (user.role !== 'customer' || user.mfa_enabled) {
        if (beginMfa) return beginMfa(user, origin);
        throw new SessionError('MFA_REQUIRED', 403);
      }
      const material = refreshMaterial();
      const state = await repository.create({ ...material, userId: user.id, sessionId: randomUUID(), passwordHash: user.password_hash });
      return tokenResponse(codec, state, material);
    },
    async authenticate(header) {
      if (typeof header !== 'string' || !/^Bearer [^\s]+$/.test(header)) throw new SessionError('INVALID_ACCESS_TOKEN');
      const claims = await codec.verify(header.slice(7));
      const user = await repository.active(claims.sub, claims.sid);
      if (!user) throw new SessionError();
      return { sub: claims.sub, sid: claims.sid, user: projectUser(user), assurance: { mfa: Boolean(user.mfa_verified_at) } };
    }
  };
}
