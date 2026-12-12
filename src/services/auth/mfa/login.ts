import type { Database } from '../../../types.js';
import type { AuthSettings, UserRow, MfaVerification } from '../../../types/auth.js';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { refreshMaterial, tokenResponse } from '../../../utils/auth/tokens.js';
import { SessionError } from '../../../utils/auth/errors.js';
import { jwtCodec } from '../../../utils/auth/jwt.js';
import { startLogin, completeLogin } from '../../../repositories/auth/mfa.js';
import { authenticationProof } from './proof.js';

export async function beginMfa(database: Database | undefined, settings: AuthSettings, snapshot: UserRow, origin: string | undefined) {
  if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  const policy = settings.enabled ? settings.webauthn : undefined;
  if (!policy?.enabled || !policy.origins.includes(origin || '')) throw new SessionError('MFA_REQUIRED', 403);
  return startLogin(database, policy, snapshot, origin, credentials => generateAuthenticationOptions({
    rpID: policy.rpId, userVerification: 'required', timeout: 60000,
    allowCredentials: credentials.map(c => ({ id: c.credential_id }))
  }));
}

export async function finishMfa(database: Database | undefined, settings: AuthSettings, input: MfaVerification, origin: string | undefined) {
  if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  const material = refreshMaterial();
  const state = await completeLogin(database, settings, input, origin, material, authenticationProof);
  return tokenResponse(jwtCodec(settings), state, material);
}
