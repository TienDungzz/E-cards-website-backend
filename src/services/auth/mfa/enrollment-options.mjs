import { generateRegistrationOptions } from '@simplewebauthn/server';
import { verifyPassword } from '../../../utils/auth/passwords.mjs';
import { SessionError } from '../../../utils/auth/errors.mjs';
import { customerAllowed } from '../../../repositories/auth/sessions.mjs';
import { enrollmentPolicy } from './enrollment-policy.mjs';
import { enrollmentUser, startEnrollment } from '../../../repositories/auth/enrollment.mjs';

export async function beginEnrollment(database, settings, identity, input, origin) {
  const policy = enrollmentPolicy(settings, origin);
  const snapshot = await enrollmentUser(database, identity.sub);
  if (!customerAllowed(snapshot)) throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  if (!await verifyPassword(input.password, snapshot.password_hash)) throw new SessionError('INVALID_CREDENTIALS');
  return startEnrollment(database, identity, snapshot, policy, origin, input, user => generateRegistrationOptions({
    rpName: 'E-cards', rpID: policy.rpId, userID: new Uint8Array(Buffer.from(user.id)),
    userName: user.email, userDisplayName: user.display_name || user.email,
    timeout: 60000, attestationType: 'none', supportedAlgorithmIDs: [-7, -257],
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }
  }));
}
