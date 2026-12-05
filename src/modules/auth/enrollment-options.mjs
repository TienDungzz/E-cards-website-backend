import { randomBytes, randomUUID } from 'node:crypto';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { verifyPassword } from './passwords.mjs';
import { hashToken } from './session-service.mjs';
import { SessionError } from './session-errors.mjs';
import { customerAllowed } from './session-repository.mjs';
import { enrollmentPolicy, lockEnrollmentOwner } from './enrollment-policy.mjs';

export async function beginEnrollment(database, settings, identity, input, origin) {
  const policy = enrollmentPolicy(settings, origin);
  const snapshot = (await database.query('SELECT * FROM public.users WHERE id=$1', [identity.sub])).rows[0];
  if (!customerAllowed(snapshot)) throw new SessionError('MFA_ENROLLMENT_REQUIRES_RECOVERY', 403);
  if (!await verifyPassword(input.password, snapshot.password_hash)) throw new SessionError('INVALID_CREDENTIALS');
  return database.transaction(async client => {
    const user = await lockEnrollmentOwner(client, identity);
    if (user.password_hash !== snapshot.password_hash) throw new SessionError('INVALID_CREDENTIALS');
    const options = await generateRegistrationOptions({ rpName: 'E-cards', rpID: policy.rpId,
      userID: new Uint8Array(Buffer.from(user.id)), userName: user.email, userDisplayName: user.display_name || user.email,
      timeout: 60000, attestationType: 'none', supportedAlgorithmIDs: [-7, -257],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' } });
    const id = randomUUID(), capability = randomBytes(32).toString('base64url');
    await client.query('UPDATE public.mfa_challenges SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
    await client.query(`INSERT INTO public.mfa_challenges(id,user_id,session_id,purpose,challenge,capability_hash,
      auth_role,password_fingerprint,expected_origin,rp_id,credential_label)
      VALUES($1,$2,$3,'enroll',$4,$5,$6,$7,$8,$9,$10)`, [id, user.id, identity.sid, options.challenge,
      hashToken(capability), user.role, hashToken(user.password_hash), origin, policy.rpId, input.label || 'Passkey']);
    return { challenge_id: id, enrollment_token: capability, public_key: options };
  });
}
