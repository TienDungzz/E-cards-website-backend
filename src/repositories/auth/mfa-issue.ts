import type { QueryClient } from '../../types.js';
import type { UserRow, WebauthnPolicy } from '../../types/auth.js';
import type { Issuer, SetupPurpose, SetupIssued } from '../../types/mfa-setup.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { hashToken } from '../../utils/auth/tokens.js';
import { requiredRow } from '../../infrastructure/database.js';
import { writeMfaAudit } from './mfa-state.js';
import { queueSecurityNotice } from '../security-notification.js';

export async function issueSetup(client: QueryClient, target: UserRow, purpose: SetupPurpose, issuer: Issuer,
  policy: WebauthnPolicy, origin: string, prepareNotice: PrepareSecurityNotice): Promise<SetupIssued> {
  const user = requiredRow((await client.query<UserRow>(`UPDATE public.users SET role=$2,mfa_enabled=true,mfa_state=$3,
    mfa_version=mfa_version+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,
  [target.id, purpose === 'bootstrap' ? 'admin' : target.role, purpose === 'bootstrap' ? 'bootstrap_pending' : 'recovery_pending'])).rows);
  await client.query('UPDATE public.webauthn_credentials SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL', [user.id]);
  const id = randomUUID(), token = randomBytes(32).toString('base64url');
  const { rows } = await client.query<{ expires_at: Date }>(`INSERT INTO public.mfa_setup_requests
    (id,user_id,purpose,token_hash,auth_role,identity_version,actor_user_id,operator_reference,ticket,reason,expected_origin,rp_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING expires_at`,
  [id, user.id, purpose, hashToken(token), user.role, user.mfa_version, issuer.actor_user_id,
    issuer.operator_reference, issuer.ticket, issuer.reason, origin, policy.rpId]);
  const notification = await queueSecurityNotice(client, user, 'mfa_reset', prepareNotice);
  await writeMfaAudit(client, issuer.actor_user_id, user.id, `mfa.${purpose}_authorized`, {
    request_id: id, ticket: issuer.ticket, reason: issuer.reason, operator_reference: issuer.operator_reference, notification_status: notification
  });
  return { request_id: id, setup_token: token, expires_at: requiredRow(rows).expires_at, notification_status: notification };
}
