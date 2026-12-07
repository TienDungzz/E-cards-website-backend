import type { Database } from '../../types.js';
import type { Identity, WebauthnPolicy, AuthenticationOptions } from '../../types/auth.js';
import type { ResetPolicy } from '../../types/mfa-setup.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { lockSupportUsers } from './mfa-state.js';

export async function supportOptions(database: Database, identity: Identity, targetId: string, payloadHash: string,
  policy: WebauthnPolicy, origin: string, assertPolicy: ResetPolicy,
  createOptions: (credentials: { credential_id: string }[]) => Promise<AuthenticationOptions>) {
  return database.transaction(async client => {
    const { actor, target } = await lockSupportUsers(client, identity, targetId);
    assertPolicy(actor, target);
    const credentials = (await client.query<{ credential_id: string }>(`SELECT credential_id FROM public.webauthn_credentials
      WHERE user_id=$1 AND rp_id=$2 AND revoked_at IS NULL ORDER BY created_at LIMIT 20`, [actor.id, policy.rpId])).rows;
    const options = await createOptions(credentials), id = randomUUID(), token = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_support_challenges SET consumed_at=clock_timestamp() WHERE actor_user_id=$1 AND consumed_at IS NULL', [actor.id]);
    await client.query(`INSERT INTO public.mfa_support_challenges(id,actor_user_id,session_id,target_user_id,actor_version,
      target_version,payload_hash,challenge,token_hash,expected_origin,rp_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, actor.id, identity.sid, target.id, actor.mfa_version, target.mfa_version, payloadHash, options.challenge, hashToken(token), origin, policy.rpId]);
    return { challenge_id: id, reset_token: token, public_key: options };
  });
}
