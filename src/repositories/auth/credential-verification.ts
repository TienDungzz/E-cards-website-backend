import type { Database } from '../../types.js';
import type { Identity, ChallengeRow, RegistrationProof, EnrollmentVerification } from '../../types/auth.js';
import type { ReauthConsumer } from '../../types/reauth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { randomUUID } from 'node:crypto';
import { SessionError } from '../../utils/auth/errors.js';
import { hashToken } from '../../utils/auth/tokens.js';
import { authorizeReauth, consumeReauth } from './reauth-grant.js';
import { queueSecurityNotice } from '../security-notification.js';
import { writeMfaAudit } from './mfa-state.js';
import { lockReauthIdentity } from './reauth-state.js';

export async function verifyCredentialEnrollment(database: Database, identity: Identity, input: EnrollmentVerification,
  token: string | undefined, policy: ReauthConsumer, proof: RegistrationProof, notice: PrepareSecurityNotice) {
  return database.transaction(async client => {
    const state = await lockReauthIdentity(client, identity);
    const preliminary = (await client.query<ChallengeRow>(`SELECT * FROM public.mfa_challenges WHERE id=$1 AND user_id=$2
      AND session_id=$3 AND purpose='enroll' AND reauth_grant_id IS NOT NULL`, [input.challenge_id, identity.sub, identity.sid])).rows[0];
    if (!preliminary) throw new SessionError('MFA_VERIFICATION_FAILED');
    const { user, grant } = await authorizeReauth(client, identity, { action: 'mfa.credentials.add', resource_id: identity.sub,
      payload: { label: preliminary.credential_label } }, state.user.mfa_version, token, policy);
    const row = (await client.query<ChallengeRow>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.mfa_challenges WHERE id=$1
      AND reauth_grant_id=$2 AND user_id=$3 AND session_id=$4 AND capability_hash=$5 AND purpose='enroll' FOR UPDATE`,
    [input.challenge_id, grant.id, identity.sub, identity.sid, hashToken(input.enrollment_token)])).rows[0];
    if (!row || !row.live || row.consumed_at || row.attempts >= 5 || row.credential_label !== preliminary.credential_label ||
      row.expected_origin !== policy.origin || row.rp_id !== policy.rpId || row.auth_role !== user.role || row.password_fingerprint !== hashToken(user.password_hash)) {
      return { error: 'MFA_VERIFICATION_FAILED' };
    }
    await client.query('UPDATE public.mfa_challenges SET attempts=attempts+1 WHERE id=$1', [row.id]);
    await client.query('UPDATE public.reauth_grants SET attempts=attempts+1 WHERE id=$1', [grant.id]);
    let info;
    try { info = await proof(row, input.response); } catch {
      await client.query('UPDATE public.mfa_challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END WHERE id=$1', [row.id]);
      await client.query('UPDATE public.reauth_grants SET revoked_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE revoked_at END WHERE id=$1', [grant.id]);
      return { error: 'MFA_VERIFICATION_FAILED' };
    }
    const consumed = await client.query(`UPDATE public.mfa_challenges SET consumed_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND consumed_at IS NULL RETURNING id`, [row.id]);
    if (!consumed.rows.length) throw new SessionError('MFA_VERIFICATION_FAILED');
    await consumeReauth(client, grant);
    const id = randomUUID(), credential = info.credential;
    const inserted = await client.query(`INSERT INTO public.webauthn_credentials(id,user_id,credential_id,public_key,rp_id,sign_count,label,transports,device_type,backed_up)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(credential_id) DO NOTHING RETURNING id`,
    [id, user.id, credential.id, Buffer.from(credential.publicKey), policy.rpId, credential.counter, row.credential_label,
      JSON.stringify(credential.transports || []), info.credentialDeviceType, info.credentialBackedUp]);
    if (!inserted.rows.length) throw new SessionError('MFA_VERIFICATION_FAILED');
    await client.query('UPDATE public.users SET mfa_version=mfa_version+1,updated_at=clock_timestamp() WHERE id=$1', [user.id]);
    const notification = await queueSecurityNotice(client, user, 'mfa_setup_completed', notice);
    await writeMfaAudit(client, user.id, user.id, 'mfa.credential_added', { credential_id: id, reauth_grant_id: grant.id, notification_status: notification });
    return { credential: { id, label: row.credential_label }, reauthentication_required: true, notification_status: notification };
  });
}
