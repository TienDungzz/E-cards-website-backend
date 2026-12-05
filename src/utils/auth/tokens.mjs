import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SessionError } from './errors.mjs';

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
