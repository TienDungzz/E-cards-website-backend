import type { UserProjection, SessionState, RefreshMaterial } from '../../types/auth.js';
import type { jwtCodec } from './jwt.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SessionError } from './errors.js';

export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
export const projectUser = (user: UserProjection) => ({ id: user.id, email: user.email, display_name: user.display_name,
  role: user.role, email_verified_at: new Date(user.email_verified_at || 0).toISOString() });

export function refreshMaterial() {
  const raw = randomBytes(32).toString('base64url');
  return { raw, refreshId: randomUUID(), refreshHash: hashToken(raw) };
}

export async function tokenResponse(codec: ReturnType<typeof jwtCodec> | undefined, state: SessionState, material: RefreshMaterial) {
  if ('error' in state) throw new SessionError(state.error);
  if (!codec) throw new SessionError();
  return { data: { ...await codec.sign(state.user.id, state.sessionId, state.expiresAt), user: projectUser(state.user) },
    refreshToken: material.raw, expiresAt: state.expiresAt };
}
