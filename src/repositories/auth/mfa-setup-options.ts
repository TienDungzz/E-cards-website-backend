import type { Database } from '../../types.js';
import type { UserRow, WebauthnPolicy } from '../../types/auth.js';
import type { SetupOptionsInput, SetupValidator, CreateRegistration } from '../../types/mfa-setup.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { lockSetup, setupFailure } from './mfa-setup.js';

export async function setupOptions(database: Database, input: SetupOptionsInput, policy: WebauthnPolicy,
  origin: string | undefined, snapshot: UserRow | undefined, passwordValid: boolean, validate: SetupValidator, create: CreateRegistration) {
  return database.transaction(async client => {
    const { request, user } = await lockSetup(client, input);
    if (!validate(request, user, origin, policy) || !user) return { error: 'MFA_SETUP_INVALID' };
    if (!passwordValid || !snapshot || snapshot.mfa_version !== user.mfa_version || snapshot.password_hash !== user.password_hash) {
      await client.query('UPDATE public.mfa_setup_requests SET attempts=attempts+1 WHERE id=$1', [request.id]);
      return setupFailure(client, request.id);
    }
    const options = await create(user), id = randomUUID(), token = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_challenges SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
    await client.query(`INSERT INTO public.mfa_challenges(id,user_id,purpose,setup_request_id,challenge,capability_hash,
      auth_role,password_fingerprint,expected_origin,rp_id,credential_label)
      VALUES($1,$2,'setup',$3,$4,$5,$6,$7,$8,$9,$10)`, [id, user.id, request.id, options.challenge,
      hashToken(token), user.role, hashToken(user.password_hash), origin, policy.rpId, input.label?.trim() || 'Passkey']);
    return { challenge_id: id, enrollment_token: token, public_key: options };
  });
}
