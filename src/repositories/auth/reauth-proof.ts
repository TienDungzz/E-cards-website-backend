import type { Database, QueryClient } from '../../types.js';
import type { Identity, UserRow, AuthSettings, AuthenticationProof, CredentialRow } from '../../types/auth.js';
import type { ReauthChallenge, ReauthVerification } from '../../types/reauth.js';
import { hashToken } from '../../utils/auth/tokens.js';

export async function readReauthProof(database: Database, identity: Identity, input: ReauthVerification) {
  const row = (await database.query<ReauthChallenge>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.reauth_challenges
    WHERE id=$1 AND user_id=$2 AND session_id=$3 AND token_hash=$4`, [input.challenge_id, identity.sub, identity.sid, hashToken(input.challenge_token)])).rows[0];
  const user = (await database.query<UserRow>('SELECT * FROM public.users WHERE id=$1', [identity.sub])).rows[0];
  return { row, user };
}

export async function verifyReauthAssertion(client: QueryClient, row: ReauthChallenge, input: ReauthVerification, settings: AuthSettings, proof: AuthenticationProof) {
  if (!input.response || !row.rp_id) throw new Error('WebAuthn proof is required.');
  const credential = (await client.query<CredentialRow>(`SELECT * FROM public.webauthn_credentials
    WHERE credential_id=$1 AND user_id=$2 AND rp_id=$3 AND revoked_at IS NULL FOR UPDATE`, [input.response.id, row.user_id, row.rp_id])).rows[0];
  if (!credential) throw new Error('Credential is unavailable.');
  const info = await proof(credential, { ...row, rp_id: row.rp_id }, input.response, settings);
  await client.query('UPDATE public.webauthn_credentials SET sign_count=$2,backed_up=$3,last_used_at=clock_timestamp() WHERE id=$1',
    [credential.id, info.newCounter, info.credentialBackedUp]);
  return credential.id;
}
