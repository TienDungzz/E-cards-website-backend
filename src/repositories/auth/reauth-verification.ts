import type { Database, QueryClient } from '../../types.js';
import type { Identity, AuthSettings, AuthenticationProof, UserRow } from '../../types/auth.js';
import type { ReauthChallenge, ReauthVerification } from '../../types/reauth.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { requiredRow } from '../../infrastructure/database.js';
import { lockReauthIdentity } from './reauth-state.js';
import { verifyReauthAssertion } from './reauth-proof.js';
import { writeMfaAudit } from './mfa-state.js';

async function issueReauthGrant(client: QueryClient, row: ReauthChallenge, credentialId: string | null) {
  const consumed = await client.query(`UPDATE public.reauth_challenges SET consumed_at=clock_timestamp() WHERE id=$1 AND consumed_at IS NULL
    AND expires_at>clock_timestamp() AND EXISTS(SELECT 1 FROM public.sessions WHERE id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()) RETURNING id`, [row.id, row.session_id]);
  if (!consumed.rows.length) return { error: 'REAUTH_VERIFICATION_FAILED' };
  await client.query(`UPDATE public.reauth_grants SET revoked_at=COALESCE(revoked_at,clock_timestamp())
    WHERE session_id=$1 AND action=$2 AND resource_id=$3 AND consumed_at IS NULL`, [row.session_id, row.action, row.resource_id]);
  const id = randomUUID(), token = randomBytes(32).toString('base64url');
  const { rows } = await client.query<{ expires_at: Date }>(`INSERT INTO public.reauth_grants(id,user_id,session_id,source_challenge_id,identity_version,
    verified_method,credential_id,action,resource_id,payload_hash,binding_key_id,token_hash,expected_origin,rp_id,expires_at)
    SELECT $1,user_id,session_id,id,identity_version,method,$2,action,resource_id,payload_hash,binding_key_id,$3,expected_origin,rp_id,
      LEAST(statement_timestamp()+interval '5 minutes',(SELECT expires_at FROM public.sessions WHERE id=session_id))
    FROM public.reauth_challenges WHERE id=$4 RETURNING expires_at`, [id, credentialId, hashToken(token), row.id]);
  await writeMfaAudit(client, row.user_id, row.user_id, 'auth.reauthenticated', { grant_id: id, action: row.action, resource_id: row.resource_id, method: row.method });
  return { reauth_token: token, action: row.action, resource_id: row.resource_id, resource_version: row.identity_version, expires_at: requiredRow(rows).expires_at };
}

export async function verifyReauth(database: Database, identity: Identity, input: ReauthVerification, origin: string,
  keyId: string, settings: AuthSettings, snapshot: UserRow | undefined, passwordValid: boolean, proof: AuthenticationProof) {
  return database.transaction(async client => {
    const { user } = await lockReauthIdentity(client, identity);
    const row = (await client.query<ReauthChallenge>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.reauth_challenges
      WHERE id=$1 AND user_id=$2 AND session_id=$3 AND token_hash=$4 FOR UPDATE`, [input.challenge_id, user.id, identity.sid, hashToken(input.challenge_token)])).rows[0];
    if (!row || !row.live || row.consumed_at || row.attempts >= 5 || row.identity_version !== user.mfa_version ||
      row.expected_origin !== origin || row.binding_key_id !== keyId) return { error: 'REAUTH_VERIFICATION_FAILED' };
    await client.query('UPDATE public.reauth_challenges SET attempts=attempts+1 WHERE id=$1', [row.id]);
    let credentialId: string | null = null;
    try {
      if (row.method === 'webauthn') credentialId = await verifyReauthAssertion(client, row, input, settings, proof);
      else if (!passwordValid || user.mfa_enabled || user.role !== 'customer' || row.action !== 'account.password.change' ||
        snapshot?.mfa_version !== user.mfa_version || snapshot.password_hash !== user.password_hash) throw new Error('Password proof is invalid.');
    } catch {
      await client.query('UPDATE public.reauth_challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END WHERE id=$1', [row.id]);
      return { error: 'REAUTH_VERIFICATION_FAILED' };
    }
    return issueReauthGrant(client, row, credentialId);
  });
}
