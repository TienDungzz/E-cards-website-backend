import type { Database, QueryClient } from '../../types.js';
import type { UserRow, SessionRow, Identity, WebauthnPolicy, EnrollmentInput, RegistrationOptions, ChallengeRow, RegistrationInfo, AuthSettings, EnrollmentVerification, RegistrationProof, ValidChallenge, EnrollmentResult } from '../../types/auth.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { SessionError } from '../../utils/auth/errors.js';
import { customerAllowed } from './sessions.js';

export const enrollmentUser = async (database: Database, id: string) => (await database.query<UserRow>('SELECT * FROM public.users WHERE id=$1', [id])).rows[0];

export async function lockEnrollmentOwner(client: QueryClient, identity: Identity) {
  const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [identity.sub])).rows[0];
  const session = (await client.query<SessionRow>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.sessions
    WHERE id=$1 AND user_id=$2 FOR UPDATE`, [identity.sid, identity.sub])).rows[0];
  if (!customerAllowed(user) || !session?.live || session.revoked_at || session.auth_role !== user.role || session.mfa_verified_at) {
    throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  }
  const existing = await client.query('SELECT id FROM public.webauthn_credentials WHERE user_id=$1 LIMIT 1', [user.id]);
  if (existing.rows.length) throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  return user;
}

export async function startEnrollment(database: Database, identity: Identity, snapshot: UserRow, policy: WebauthnPolicy, origin: string | undefined, input: EnrollmentInput, createOptions: (user: UserRow) => Promise<RegistrationOptions>) {
  return database.transaction(async client => {
    const user = await lockEnrollmentOwner(client, identity);
    if (user.password_hash !== snapshot.password_hash) throw new SessionError('INVALID_CREDENTIALS');
    const options = await createOptions(user);
    const id = randomUUID(), capability = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_challenges SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
    await client.query(`INSERT INTO public.mfa_challenges(id,user_id,session_id,purpose,challenge,capability_hash,
      auth_role,password_fingerprint,expected_origin,rp_id,credential_label)
      VALUES($1,$2,$3,'enroll',$4,$5,$6,$7,$8,$9,$10)`, [id, user.id, identity.sid, options.challenge,
      hashToken(capability), user.role, hashToken(user.password_hash), origin, policy.rpId, input.label?.trim() || 'Passkey']);
    return { challenge_id: id, enrollment_token: capability, public_key: options };
  });
}

async function rejectProof(client: QueryClient, id: string) {
  await client.query(`UPDATE public.mfa_challenges SET consumed_at=CASE WHEN attempts>=5
    THEN clock_timestamp() ELSE consumed_at END WHERE id=$1`, [id]);
  return { error: 'MFA_VERIFICATION_FAILED' };
}

async function saveCredential(client: QueryClient, challenge: ChallengeRow, info: RegistrationInfo): Promise<EnrollmentResult> {
  const consumed = await client.query(`UPDATE public.mfa_challenges SET consumed_at=clock_timestamp()
    WHERE id=$1 AND expires_at>clock_timestamp() AND consumed_at IS NULL AND EXISTS
    (SELECT 1 FROM public.sessions WHERE id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()) RETURNING id`,
  [challenge.id, challenge.session_id]);
  if (!consumed.rows.length) return { error: 'MFA_VERIFICATION_FAILED' };
  const id = randomUUID(), credential = info.credential;
  const inserted = await client.query(`INSERT INTO public.webauthn_credentials
    (id,user_id,credential_id,public_key,rp_id,sign_count,label,transports,device_type,backed_up)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(credential_id) DO NOTHING RETURNING id`,
  [id, challenge.user_id, credential.id, Buffer.from(credential.publicKey), challenge.rp_id, credential.counter,
    challenge.credential_label, JSON.stringify(credential.transports || []), info.credentialDeviceType, info.credentialBackedUp]);
  if (!inserted.rows.length) return { error: 'MFA_VERIFICATION_FAILED' };
  // Identity triggers revoke all prior sessions, refresh tokens and pending challenges atomically.
  await client.query('UPDATE public.users SET mfa_enabled=true WHERE id=$1', [challenge.user_id]);
  return { credential: { id, label: challenge.credential_label }, reauthentication_required: true };
}

export async function verifyEnrollment(database: Database, settings: AuthSettings, identity: Identity, input: EnrollmentVerification, origin: string | undefined, registrationProof: RegistrationProof, validChallenge: ValidChallenge): Promise<EnrollmentResult> {
  return database.transaction(async client => {
    const user = await lockEnrollmentOwner(client, identity);
    const challenge = (await client.query<ChallengeRow>(`SELECT *,expires_at>clock_timestamp() AS live FROM public.mfa_challenges
      WHERE id=$1 AND capability_hash=$2 AND user_id=$3 AND session_id=$4 AND purpose='enroll' AND reauth_grant_id IS NULL FOR UPDATE`,
    [input.challenge_id, hashToken(input.enrollment_token), identity.sub, identity.sid])).rows[0];
    if (!validChallenge(challenge, user, identity, origin, settings)) return { error: 'MFA_VERIFICATION_FAILED' };
    await client.query('UPDATE public.mfa_challenges SET attempts=attempts+1 WHERE id=$1', [challenge.id]);
    let info;
    try { info = await registrationProof(challenge, input.response); } catch { return rejectProof(client, challenge.id); }
    return saveCredential(client, challenge, info);
  });
}
