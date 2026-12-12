import type { Database, QueryClient } from '../../types.js';
import type { UserRow, WebauthnPolicy, AuthenticationOptions, ChallengeRow, CredentialRow, AuthSettings, MfaVerification, RefreshMaterial, SessionState } from '../../types/auth.js';
import type { AuthenticationProof } from '../../types/auth.js';
import { requiredRow } from '../../infrastructure/database.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { SessionError } from '../../utils/auth/errors.js';
import { writeSecurityAudit } from '../security-audit.js';

export async function startLogin(database: Database, policy: WebauthnPolicy, snapshot: UserRow, origin: string | undefined, createOptions: (credentials: { credential_id: string }[]) => Promise<AuthenticationOptions>) {
  return database.transaction(async client => {
    const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [snapshot.id])).rows[0];
    if (!user || user.password_hash !== snapshot.password_hash || user.status !== 'active' || user.mfa_state !== 'active' || !user.email_verified_at) throw new SessionError('INVALID_CREDENTIALS');
    const credentials = (await client.query<{ credential_id: string }>(`SELECT credential_id FROM public.webauthn_credentials
      WHERE user_id=$1 AND rp_id=$2 AND revoked_at IS NULL ORDER BY created_at LIMIT 20`, [user.id, policy.rpId])).rows;
    if (!user.mfa_enabled || !credentials.length) throw new SessionError('MFA_REQUIRED', 403);
    const options = await createOptions(credentials);
    const id = randomUUID(), capability = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_challenges SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
    await client.query(`INSERT INTO public.mfa_challenges(id,user_id,purpose,challenge,capability_hash,auth_role,password_fingerprint,expected_origin,rp_id)
      VALUES($1,$2,'login',$3,$4,$5,$6,$7,$8)`, [id, user.id, options.challenge, hashToken(capability), user.role, hashToken(user.password_hash), origin, policy.rpId]);
    return { pending: { status: 'mfa_required', challenge_id: id, login_token: capability, public_key: options } };
  });
}

async function verifyCredential(client: QueryClient, challenge: ChallengeRow, response: MfaVerification['response'], settings: AuthSettings, verifyProof: AuthenticationProof) {
  const row = (await client.query<CredentialRow>(`SELECT * FROM public.webauthn_credentials
    WHERE credential_id=$1 AND user_id=$2 AND rp_id=$3 AND revoked_at IS NULL FOR UPDATE`, [response.id, challenge.user_id, challenge.rp_id])).rows[0];
  if (!row) throw new Error('Invalid credential.');
  const info = await verifyProof(row, challenge, response, settings);
  await client.query('UPDATE public.webauthn_credentials SET sign_count=$2,backed_up=$3,last_used_at=clock_timestamp() WHERE id=$1',
    [row.id, info.newCounter, info.credentialBackedUp]);
  return row.id;
}

export async function completeLogin(database: Database, settings: AuthSettings, input: MfaVerification, origin: string | undefined, material: RefreshMaterial, verifyProof: AuthenticationProof): Promise<SessionState> {
  const target = (await database.query<{ user_id: string }>("SELECT user_id FROM public.mfa_challenges WHERE id=$1 AND capability_hash=$2 AND purpose='login'", [input.challenge_id, hashToken(input.login_token)])).rows[0];
  if (!target) return { error: 'MFA_VERIFICATION_FAILED' };
  return database.transaction(async client => {
    const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [target.user_id])).rows[0];
    const c = (await client.query<ChallengeRow>('SELECT *,expires_at>clock_timestamp() AS live FROM public.mfa_challenges WHERE id=$1 FOR UPDATE', [input.challenge_id])).rows[0];
    if (!c || !c.live || c.consumed_at || c.attempts >= 5) return { error: 'MFA_VERIFICATION_FAILED' };
    await client.query('UPDATE public.mfa_challenges SET attempts=attempts+1 WHERE id=$1', [c.id]);
    let credentialId;
    try {
      if (!user || user.status !== 'active' || user.mfa_state !== 'active' || !user.mfa_enabled || !user.email_verified_at || user.role !== c.auth_role ||
        hashToken(user.password_hash) !== c.password_fingerprint || origin !== c.expected_origin) throw new Error();
      credentialId = await verifyCredential(client, c, input.response, settings, verifyProof);
    } catch {
      await client.query('UPDATE public.mfa_challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END WHERE id=$1', [c.id]);
      return { error: 'MFA_VERIFICATION_FAILED' };
    }
    const consumed = await client.query(`UPDATE public.mfa_challenges SET consumed_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND consumed_at IS NULL RETURNING id`, [c.id]);
    if (!consumed.rows.length) return { error: 'MFA_VERIFICATION_FAILED' };
    const sid = randomUUID();
    const session = await client.query<{ expires_at: Date }>(`INSERT INTO public.sessions(id,user_id,auth_role,expires_at,password_verified_at,mfa_verified_at,mfa_credential_id)
      VALUES($1,$2,$3,clock_timestamp()+interval '7 days',$4,clock_timestamp(),$5) RETURNING expires_at`, [sid, user.id, user.role, c.password_verified_at, credentialId]);
    await client.query(`INSERT INTO public.refresh_tokens(id,session_id,token_hash,expires_at)
      SELECT $1,id,$3,expires_at FROM public.sessions WHERE id=$2`, [material.refreshId, sid, material.refreshHash]);
    if (!user) throw new SessionError();
    await writeSecurityAudit(client, user.id, user.id, 'auth.session_created', { session_id: sid, method: 'webauthn', role: user.role });
    return { user, sessionId: sid, expiresAt: requiredRow(session.rows).expires_at };
  });
}
