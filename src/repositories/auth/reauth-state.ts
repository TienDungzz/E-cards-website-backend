import type { QueryClient } from '../../types.js';
import type { Identity, UserRow, SessionRow, CredentialRow } from '../../types/auth.js';
import type { ReauthIntent, ReauthResource } from '../../types/reauth.js';
import { SessionError } from '../../utils/auth/errors.js';
import { sessionAllowed } from './sessions.js';

export async function lockReauthIdentity(client: QueryClient, identity: Identity) {
  const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [identity.sub])).rows[0];
  const session = (await client.query<SessionRow>(`SELECT s.*,expires_at>clock_timestamp() AS live,
    EXISTS(SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=s.user_id AND c.revoked_at IS NULL) AS passkey_active
    FROM public.sessions s WHERE id=$1 AND user_id=$2 AND (s.mfa_verified_at IS NULL OR s.mfa_verified_at<=clock_timestamp()) FOR UPDATE`, [identity.sid, identity.sub])).rows[0];
  if (!user || !session?.live || session.revoked_at || !sessionAllowed(user, session)) throw new SessionError();
  return { user, session };
}

export async function reauthResource(client: QueryClient, identity: Identity, intent: ReauthIntent, rpId: string | undefined): Promise<ReauthResource> {
  const state = await lockReauthIdentity(client, identity);
  const credentials = (await client.query<CredentialRow>(`SELECT * FROM public.webauthn_credentials
    WHERE user_id=$1 AND revoked_at IS NULL AND rp_id=$2 ORDER BY created_at LIMIT 21`, [identity.sub, rpId || ''])).rows;
  if (intent.action === 'mfa.credentials.revoke') {
    if (!credentials.some(c => c.id === intent.resource_id)) throw new SessionError('NOT_FOUND', 404);
    if (credentials.length < 2) throw new SessionError('LAST_MFA_CREDENTIAL', 403);
  } else if (intent.resource_id !== identity.sub) throw new SessionError('FORBIDDEN', 403);
  if (intent.action !== 'account.password.change' && (!state.user.mfa_enabled || !state.session.mfa_verified_at)) throw new SessionError('MFA_REQUIRED', 403);
  if (intent.action === 'mfa.credentials.add' && credentials.length >= 20) throw new SessionError('MFA_CREDENTIAL_LIMIT', 403);
  return { ...state, credentials };
}
