import type { Database, QueryClient } from '../../types.js';
import type { Identity, WebauthnPolicy, AuthSettings, AuthenticationProof, CredentialRow } from '../../types/auth.js';
import type { ResetVerification, SupportChallenge, ResetPolicy } from '../../types/mfa-setup.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { hashToken } from '../../utils/auth/tokens.js';
import { lockSupportUsers } from './mfa-state.js';
import { issueSetup } from './mfa-issue.js';

async function failed(client: QueryClient, id: string) {
  await client.query('UPDATE public.mfa_support_challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END WHERE id=$1', [id]);
  return { error: 'MFA_VERIFICATION_FAILED' };
}

export async function verifySupport(database: Database, identity: Identity, targetId: string, input: ResetVerification,
  payloadHash: string, policy: WebauthnPolicy, origin: string, settings: AuthSettings,
  assertPolicy: ResetPolicy, proof: AuthenticationProof, notice: PrepareSecurityNotice) {
  return database.transaction(async client => {
    const { actor, target } = await lockSupportUsers(client, identity, targetId);
    assertPolicy(actor, target);
    const row = (await client.query<SupportChallenge>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.mfa_support_challenges
      WHERE id=$1 AND actor_user_id=$2 AND session_id=$3 AND token_hash=$4 FOR UPDATE`,
    [input.challenge_id, actor.id, identity.sid, hashToken(input.reset_token)])).rows[0];
    if (!row || !row.live || row.consumed_at || row.attempts >= 5) return { error: 'MFA_VERIFICATION_FAILED' };
    await client.query('UPDATE public.mfa_support_challenges SET attempts=attempts+1 WHERE id=$1', [row.id]);
    if (row.target_user_id !== targetId || row.payload_hash !== payloadHash || row.actor_version !== actor.mfa_version ||
      row.target_version !== target.mfa_version || row.expected_origin !== origin || row.rp_id !== policy.rpId) return failed(client, row.id);
    const credential = (await client.query<CredentialRow>(`SELECT * FROM public.webauthn_credentials
      WHERE credential_id=$1 AND user_id=$2 AND rp_id=$3 AND revoked_at IS NULL FOR UPDATE`, [input.response.id, actor.id, policy.rpId])).rows[0];
    if (!credential) return failed(client, row.id);
    let info;
    try { info = await proof(credential, { ...row, user_id: actor.id }, input.response, settings); } catch { return failed(client, row.id); }
    const consumed = await client.query(`UPDATE public.mfa_support_challenges SET consumed_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND consumed_at IS NULL AND EXISTS
      (SELECT 1 FROM public.sessions WHERE id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()) RETURNING id`, [row.id, identity.sid]);
    if (!consumed.rows.length) return { error: 'MFA_VERIFICATION_FAILED' };
    await client.query('UPDATE public.webauthn_credentials SET sign_count=$2,backed_up=$3,last_used_at=clock_timestamp() WHERE id=$1',
      [credential.id, info.newCounter, info.credentialBackedUp]);
    return issueSetup(client, target, 'recovery', {
      actor_user_id: actor.id, operator_reference: null, ticket: input.ticket, reason: input.reason
    }, policy, origin, notice);
  });
}
