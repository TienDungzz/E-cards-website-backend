import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { SessionError } from '../../../utils/auth/errors.mjs';
import { enrollmentPolicy, validEnrollmentChallenge } from './enrollment-policy.mjs';
import { verifyEnrollment } from '../../../repositories/auth/enrollment.mjs';

async function registrationProof(challenge, response) {
  const result = await verifyRegistrationResponse({ response, expectedChallenge: challenge.challenge,
    expectedOrigin: challenge.expected_origin, expectedRPID: challenge.rp_id,
    requireUserPresence: true, requireUserVerification: true, supportedAlgorithmIDs: [-7, -257] });
  const info = result.registrationInfo;
  if (!result.verified || !info?.userVerified || info.credential.id !== response.id || response.rawId !== response.id ||
    Buffer.from(response.id, 'base64url').toString('base64url') !== response.id) throw new Error('Invalid registration.');
  return info;
}

export async function finishEnrollment(database, settings, identity, input, origin) {
  enrollmentPolicy(settings, origin);
  const result = await verifyEnrollment(database, settings, identity, input, origin, registrationProof, validEnrollmentChallenge);
  if (result.error) throw new SessionError(result.error);
  return result;
}
