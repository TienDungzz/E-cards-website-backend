import { customerAllowed } from './session-repository.mjs';
import { SessionError } from './session-errors.mjs';
import { hashToken } from './session-service.mjs';

export async function lockEnrollmentOwner(client, identity) {
  const user = (await client.query('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [identity.sub])).rows[0];
  const session = (await client.query(`SELECT *,expires_at>clock_timestamp() AS live FROM public.sessions
    WHERE id=$1 AND user_id=$2 FOR UPDATE`, [identity.sid, identity.sub])).rows[0];
  if (!customerAllowed(user) || !session?.live || session.revoked_at || session.auth_role !== user.role || session.mfa_verified_at) {
    throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  }
  const existing = await client.query('SELECT id FROM public.webauthn_credentials WHERE user_id=$1 LIMIT 1', [user.id]);
  if (existing.rows.length) throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  return user;
}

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
