import type { Database } from '../../types.js';
import type { Identity, AuthenticationOptions, UserRow, CredentialRow } from '../../types/auth.js';
import type { ReauthIntent, ReauthBinding, ReauthMethod } from '../../types/reauth.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { reauthResource } from './reauth-state.js';

export interface ReauthPolicy {
  origin: string; rpId: string | undefined;
  bind(intent: ReauthIntent, version: string): ReauthBinding;
  method(user: UserRow, intent: ReauthIntent): ReauthMethod;
  create(credentials: CredentialRow[], method: ReauthMethod): Promise<AuthenticationOptions | undefined>;
}

export async function reauthOptions(database: Database, identity: Identity, intent: ReauthIntent, policy: ReauthPolicy) {
  return database.transaction(async client => {
    const { user, session, credentials } = await reauthResource(client, identity, intent, policy.rpId);
    const method = policy.method(user, intent), options = await policy.create(credentials, method);
    const binding = policy.bind(intent, user.mfa_version), id = randomUUID(), token = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.reauth_challenges SET consumed_at=clock_timestamp() WHERE session_id=$1 AND consumed_at IS NULL', [session.id]);
    await client.query(`INSERT INTO public.reauth_challenges(id,user_id,session_id,identity_version,method,action,resource_id,
      payload_hash,binding_key_id,challenge,token_hash,expected_origin,rp_id,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,LEAST(statement_timestamp()+interval '5 minutes',$14::timestamptz))`,
    [id, user.id, session.id, user.mfa_version, method, binding.action, binding.resource_id, binding.payload_hash, binding.binding_key_id,
      options?.challenge || randomBytes(32).toString('base64url'), hashToken(token), policy.origin, method === 'webauthn' ? policy.rpId : null, session.expires_at]);
    return { challenge_id: id, challenge_token: token, method, resource_version: user.mfa_version, ...(options ? { public_key: options } : {}) };
  });
}
