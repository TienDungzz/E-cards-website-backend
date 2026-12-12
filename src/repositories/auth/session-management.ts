import type { Database } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { SessionMetadata } from '../../types/session-management.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { SessionError } from '../../utils/auth/errors.js';
import { lockReauthIdentity } from './reauth-state.js';
import { revokeSessionFamily } from './session-revocation.js';

export async function listUserSessions(database: Database, identity: Identity, limit: number, cursorId: string | null) {
  return database.transaction(async client => {
    const { user } = await lockReauthIdentity(client, identity);
    if (cursorId) {
      const cursor = await client.query('SELECT id FROM public.sessions WHERE id=$1 AND user_id=$2', [cursorId, user.id]);
      if (!cursor.rows.length) throw new SessionError('INVALID_CURSOR', 400);
    }
    const { rows } = await client.query<SessionMetadata>(`SELECT s.id,s.id=$2 AS current_session,s.created_at,s.expires_at
      FROM public.sessions s WHERE s.user_id=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.auth_role=$3
      AND (($4::boolean=false AND s.mfa_verified_at IS NULL) OR ($4=true AND s.mfa_verified_at<=clock_timestamp()
        AND EXISTS(SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=s.user_id AND c.revoked_at IS NULL)))
      AND ($5::uuid IS NULL OR (s.created_at,s.id)<(SELECT created_at,id FROM public.sessions WHERE id=$5 AND user_id=$1))
      ORDER BY s.created_at DESC,s.id DESC LIMIT $6`, [user.id, identity.sid, user.role, user.mfa_enabled, cursorId, limit + 1]);
    return rows;
  });
}

export async function revokeUserSession(database: Database, identity: Identity, sid: string, notice: PrepareSecurityNotice) {
  await database.transaction(async client => {
    const { user } = await lockReauthIdentity(client, identity);
    const target = await client.query('SELECT id FROM public.sessions WHERE id=$1 AND user_id=$2 FOR UPDATE', [sid, user.id]);
    if (!target.rows.length) throw new SessionError('NOT_FOUND', 404);
    await revokeSessionFamily(client, user, sid, 'owner', notice);
  });
}
