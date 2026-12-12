import type { QueryClient } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { ReauthIntent, ReauthConsumer, ReauthGrant } from '../../types/reauth.js';
import { timingSafeEqual } from 'node:crypto';
import { SessionError } from '../../utils/auth/errors.js';
import { hashToken } from '../../utils/auth/tokens.js';
import { reauthResource } from './reauth-state.js';

export async function authorizeReauth(client: QueryClient, identity: Identity, intent: ReauthIntent, version: string,
  token: string | undefined, policy: ReauthConsumer) {
  const state = await reauthResource(client, identity, intent, policy.rpId);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token) || state.user.mfa_version !== version) throw new SessionError('REAUTH_REQUIRED', 403);
  const binding = policy.bind(intent, version);
  const grant = (await client.query<ReauthGrant>(`SELECT g.*,expires_at>clock_timestamp() AS live FROM public.reauth_grants g
    WHERE token_hash=$1 AND user_id=$2 AND session_id=$3 FOR UPDATE`, [hashToken(token), identity.sub, identity.sid])).rows[0];
  if (!grant || !grant.live || grant.consumed_at || grant.revoked_at || grant.attempts >= 5 || grant.identity_version !== version ||
    grant.action !== binding.action || grant.resource_id !== binding.resource_id || grant.binding_key_id !== binding.binding_key_id ||
    !timingSafeEqual(Buffer.from(grant.payload_hash, 'hex'), Buffer.from(binding.payload_hash, 'hex')) || grant.expected_origin !== policy.origin) {
    throw new SessionError('REAUTH_REQUIRED', 403);
  }
  if (state.user.mfa_enabled || state.user.role !== 'customer') {
    if (grant.verified_method !== 'webauthn' || grant.rp_id !== policy.rpId || !state.credentials.some(c => c.id === grant.credential_id)) {
      throw new SessionError('REAUTH_REQUIRED', 403);
    }
  }
  return { ...state, grant };
}

export async function consumeReauth(client: QueryClient, grant: ReauthGrant) {
  const consumed = await client.query(`UPDATE public.reauth_grants SET consumed_at=clock_timestamp() WHERE id=$1
    AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() AND EXISTS
    (SELECT 1 FROM public.sessions WHERE id=$2 AND user_id=$3 AND revoked_at IS NULL AND expires_at>clock_timestamp()) RETURNING id`,
  [grant.id, grant.session_id, grant.user_id]);
  if (!consumed.rows.length) throw new SessionError('REAUTH_REQUIRED', 403);
}
