import type { Database } from '../../types.js';
import type { Identity, RegistrationOptions, UserRow, CredentialRow } from '../../types/auth.js';
import type { CredentialOptionsInput, ReauthConsumer } from '../../types/reauth.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { authorizeReauth } from './reauth-grant.js';

export async function credentialOptions(database: Database, identity: Identity, input: CredentialOptionsInput, token: string | undefined,
  policy: ReauthConsumer, create: (user: UserRow, credentials: CredentialRow[]) => Promise<RegistrationOptions>) {
  return database.transaction(async client => {
    const label = input.label.trim();
    const { user, credentials, grant } = await authorizeReauth(client, identity,
      { action: 'mfa.credentials.add', resource_id: identity.sub, payload: { label } }, input.version, token, policy);
    const options = await create(user, credentials), id = randomUUID(), capability = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_challenges SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
    await client.query(`INSERT INTO public.mfa_challenges(id,user_id,session_id,purpose,challenge,capability_hash,
      auth_role,password_fingerprint,expected_origin,rp_id,credential_label,reauth_grant_id,expires_at)
      VALUES($1,$2,$3,'enroll',$4,$5,$6,$7,$8,$9,$10,$11,LEAST(statement_timestamp()+interval '5 minutes',
        (SELECT expires_at FROM public.reauth_grants WHERE id=$11),(SELECT expires_at FROM public.sessions WHERE id=$3)))`,
    [id, user.id, identity.sid, options.challenge, hashToken(capability), user.role, hashToken(user.password_hash), policy.origin, policy.rpId, label, grant.id]);
    return { challenge_id: id, enrollment_token: capability, public_key: options, resource_version: user.mfa_version };
  });
}
