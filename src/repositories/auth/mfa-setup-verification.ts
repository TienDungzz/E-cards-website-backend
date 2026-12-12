import type { Database } from '../../types.js';
import type { ChallengeRow, WebauthnPolicy, RegistrationProof } from '../../types/auth.js';
import type { SetupVerification, SetupValidator } from '../../types/mfa-setup.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { lockSetup, setupFailure } from './mfa-setup.js';
import { writeMfaAudit } from './mfa-state.js';
import { queueSecurityNotice } from '../security-notification.js';

export async function verifySetup(database: Database, input: SetupVerification, policy: WebauthnPolicy, origin: string | undefined,
  validate: SetupValidator, proof: RegistrationProof, notice: PrepareSecurityNotice) {
  return database.transaction(async client => {
    const { request, user } = await lockSetup(client, input);
    if (!validate(request, user, origin, policy) || !user) return { error: 'MFA_SETUP_INVALID' };
    const challenge = (await client.query<ChallengeRow>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.mfa_challenges
      WHERE id=$1 AND setup_request_id=$2 AND user_id=$3 AND capability_hash=$4 AND purpose='setup' FOR UPDATE`,
    [input.challenge_id, request.id, user.id, hashToken(input.enrollment_token)])).rows[0];
    if (!challenge || !challenge.live || challenge.consumed_at || challenge.attempts >= 5 || challenge.expected_origin !== origin ||
      challenge.rp_id !== policy.rpId || challenge.auth_role !== user.role || challenge.password_fingerprint !== hashToken(user.password_hash)) {
      return { error: 'MFA_SETUP_INVALID' };
    }
    await client.query('UPDATE public.mfa_setup_requests SET attempts=attempts+1 WHERE id=$1', [request.id]);
    await client.query('UPDATE public.mfa_challenges SET attempts=attempts+1 WHERE id=$1', [challenge.id]);
    let info;
    try { info = await proof(challenge, input.response); } catch { return setupFailure(client, request.id); }
    const consumed = await client.query(`UPDATE public.mfa_setup_requests SET used_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND used_at IS NULL AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM public.mfa_challenges WHERE id=$2 AND expires_at>clock_timestamp() AND consumed_at IS NULL) RETURNING id`, [request.id, challenge.id]);
    if (!consumed.rows.length) return { error: 'MFA_SETUP_INVALID' };
    const id = randomUUID(), credential = info.credential;
    const inserted = await client.query(`INSERT INTO public.webauthn_credentials
      (id,user_id,credential_id,public_key,rp_id,sign_count,label,transports,device_type,backed_up)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(credential_id) DO NOTHING RETURNING id`,
    [id, user.id, credential.id, Buffer.from(credential.publicKey), policy.rpId, credential.counter,
      challenge.credential_label, JSON.stringify(credential.transports || []), info.credentialDeviceType, info.credentialBackedUp]);
    if (!inserted.rows.length) return { error: 'MFA_SETUP_INVALID' };
    await client.query("UPDATE public.users SET mfa_state='active',mfa_version=mfa_version+1,updated_at=clock_timestamp() WHERE id=$1", [user.id]);
    const notification = await queueSecurityNotice(client, user, 'mfa_setup_completed', notice);
    await writeMfaAudit(client, user.id, user.id, 'mfa.setup_completed', { request_id: request.id, purpose: request.purpose, credential_id: id, notification_status: notification });
    return { credential: { id, label: challenge.credential_label }, reauthentication_required: true, notification_status: notification };
  });
}
