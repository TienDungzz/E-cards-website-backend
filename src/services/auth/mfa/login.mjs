import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { refreshMaterial, tokenResponse } from '../../../utils/auth/tokens.mjs';
import { SessionError } from '../../../utils/auth/errors.mjs';
import { jwtCodec } from '../../../utils/auth/jwt.mjs';
import { startLogin, completeLogin } from '../../../repositories/auth/mfa.mjs';
import { authenticationProof } from './proof.mjs';

export async function beginMfa(database, settings, snapshot, origin) {
  const policy = settings.webauthn;
  if (!policy?.enabled || !policy.origins.includes(origin)) throw new SessionError('MFA_REQUIRED', 403);
  return startLogin(database, policy, snapshot, origin, credentials => generateAuthenticationOptions({
    rpID: policy.rpId, userVerification: 'required', timeout: 60000,
    allowCredentials: credentials.map(c => ({ id: c.credential_id }))
  }));
}

export async function finishMfa(database, settings, input, origin) {
  const material = refreshMaterial();
  const state = await completeLogin(database, settings, input, origin, material, authenticationProof);
  return tokenResponse(jwtCodec(settings), state, material);
}
