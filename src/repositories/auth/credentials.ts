import type { Database } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { ReauthConsumer, CredentialMetadata } from '../../types/reauth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { lockReauthIdentity } from './reauth-state.js';
import { authorizeReauth, consumeReauth } from './reauth-grant.js';
import { queueSecurityNotice } from '../security-notification.js';
import { writeMfaAudit } from './mfa-state.js';

export async function listCredentials(database: Database, identity: Identity, rpId: string) {
  return database.transaction(async client => {
    const { user } = await lockReauthIdentity(client, identity);
    const { rows } = await client.query<CredentialMetadata>(`SELECT c.id,c.label,c.created_at,c.last_used_at,c.id=s.mfa_credential_id AS current_session
      FROM public.webauthn_credentials c JOIN public.sessions s ON s.id=$2 AND s.user_id=c.user_id
      WHERE c.user_id=$1 AND c.rp_id=$3 AND c.revoked_at IS NULL ORDER BY c.created_at,c.id`, [identity.sub, identity.sid, rpId]);
    return { resource_version: user.mfa_version, credentials: rows };
  });
}

export async function revokeCredential(database: Database, identity: Identity, id: string, version: string,
  token: string | undefined, policy: ReauthConsumer, notice: PrepareSecurityNotice) {
  await database.transaction(async client => {
    const { user, grant } = await authorizeReauth(client, identity, { action: 'mfa.credentials.revoke', resource_id: id, payload: {} }, version, token, policy);
    await consumeReauth(client, grant);
    await client.query('UPDATE public.webauthn_credentials SET revoked_at=clock_timestamp() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL', [id, user.id]);
    await client.query('UPDATE public.users SET mfa_version=mfa_version+1,updated_at=clock_timestamp() WHERE id=$1', [user.id]);
    const notification = await queueSecurityNotice(client, user, 'mfa_credential_revoked', notice);
    await writeMfaAudit(client, user.id, user.id, 'mfa.credential_revoked', { credential_id: id, reauth_grant_id: grant.id, notification_status: notification });
  });
}
