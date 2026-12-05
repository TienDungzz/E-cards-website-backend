import { SessionError } from '../../../utils/auth/errors.mjs';
import { hashToken } from '../../../utils/auth/tokens.mjs';

export function enrollmentPolicy(settings, origin) {
  const policy = settings.webauthn;
  if (!policy?.enabled || !policy.origins.includes(origin)) throw new SessionError('MFA_UNAVAILABLE', 403);
  return policy;
}

export function validEnrollmentChallenge(challenge, user, identity, origin, settings) {
  return challenge?.live && !challenge.consumed_at && challenge.attempts < 5 && challenge.purpose === 'enroll' &&
    challenge.user_id === identity.sub && challenge.session_id === identity.sid && challenge.auth_role === user.role &&
    challenge.password_fingerprint === hashToken(user.password_hash) && challenge.expected_origin === origin &&
    challenge.rp_id === settings.webauthn.rpId;
}
