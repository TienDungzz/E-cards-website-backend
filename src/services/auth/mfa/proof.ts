import type { CredentialRow, ProofChallenge, MfaVerification, AuthSettings } from '../../../types/auth.js';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';

export async function authenticationProof(row: CredentialRow | undefined, challenge: ProofChallenge, response: MfaVerification['response'], settings: AuthSettings) {
  if (!row || !settings.enabled || !settings.webauthn.enabled || settings.webauthn.rpId !== challenge.rp_id ||
    !settings.webauthn.origins.includes(challenge.expected_origin)) throw new Error('Invalid credential.');
  if (response.response.userHandle != null && response.response.userHandle !== Buffer.from(challenge.user_id).toString('base64url')) throw new Error('Invalid user handle.');
  const result = await verifyAuthenticationResponse({ response, expectedChallenge: challenge.challenge,
    expectedOrigin: challenge.expected_origin, expectedRPID: challenge.rp_id, requireUserVerification: true,
    credential: { id: row.credential_id, publicKey: new Uint8Array(row.public_key), counter: Number(row.sign_count) } });
  if (!result.verified || result.authenticationInfo.credentialDeviceType !== row.device_type) throw new Error('Invalid assertion.');
  return result.authenticationInfo;
}
