import type { AuthSettings, ChallengeRow, UserRow, Identity } from '../../../types/auth.js';
import { SessionError } from '../../../utils/auth/errors.js';
import { hashToken } from '../../../utils/auth/tokens.js';

export function enrollmentPolicy(settings: AuthSettings, origin: string | undefined) {
  const policy = settings.enabled ? settings.webauthn : undefined;
  if (!policy?.enabled || !policy.origins.includes(origin || '')) throw new SessionError('MFA_UNAVAILABLE', 403);
  return policy;
}

export function validEnrollmentChallenge(challenge: ChallengeRow | undefined, user: UserRow, identity: Identity, origin: string | undefined, settings: AuthSettings): challenge is ChallengeRow {
  return Boolean(settings.enabled && settings.webauthn.enabled && challenge?.live && !challenge.consumed_at && challenge.attempts < 5 && challenge.purpose === 'enroll' &&
    challenge.user_id === identity.sub && challenge.session_id === identity.sid && challenge.auth_role === user.role &&
    challenge.password_fingerprint === hashToken(user.password_hash) && challenge.expected_origin === origin &&
    challenge.rp_id === settings.webauthn.rpId);
}
