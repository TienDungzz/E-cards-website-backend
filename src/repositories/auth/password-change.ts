import type { Database } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { PasswordChangeInput, ReauthConsumer } from '../../types/reauth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { authorizeReauth, consumeReauth } from './reauth-grant.js';
import { queueSecurityNotice } from '../security-notification.js';
import { writeMfaAudit } from './mfa-state.js';

export async function authorizePasswordChange(database: Database, identity: Identity, input: PasswordChangeInput, token: string | undefined, policy: ReauthConsumer) {
  await database.transaction(async client => {
    await authorizeReauth(client, identity, { action: 'account.password.change', resource_id: identity.sub, payload: { password: input.password } }, input.version, token, policy);
  });
}

export async function changePassword(database: Database, identity: Identity, input: PasswordChangeInput, encoded: string,
  token: string | undefined, policy: ReauthConsumer, notice: PrepareSecurityNotice) {
  await database.transaction(async client => {
    const { user, grant } = await authorizeReauth(client, identity,
      { action: 'account.password.change', resource_id: identity.sub, payload: { password: input.password } }, input.version, token, policy);
    await consumeReauth(client, grant);
    await client.query('UPDATE public.users SET password_hash=$2,updated_at=clock_timestamp() WHERE id=$1', [user.id, encoded]);
    const notification = await queueSecurityNotice(client, user, 'password_changed', notice);
    await writeMfaAudit(client, user.id, user.id, 'auth.password_changed', { reauth_grant_id: grant.id, notification_status: notification });
  });
}
