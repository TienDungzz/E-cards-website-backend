import type { Database, QueryClient } from '../../types.js';
import type { UserRow, SessionRow, RefreshRow, RefreshTarget, RefreshMaterial, SessionState } from '../../types/auth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { SessionError } from '../../utils/auth/errors.js';
import { sessionAllowed, safe } from './sessions.js';
import { revokeSessionFamily, revokeUserSessions } from './session-revocation.js';

async function lockState(client: QueryClient, userId: string, sid: string) {
  const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
  const session = (await client.query<SessionRow>(`SELECT s.*,expires_at>clock_timestamp() AS live,
    EXISTS(SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=s.user_id AND c.revoked_at IS NULL) AS passkey_active FROM public.sessions s
    WHERE id=$1 AND user_id=$2 FOR UPDATE`, [sid, userId])).rows[0];
  return { user, session };
}

async function targetForHash(database: Database, hash: string) {
  return (await database.query<RefreshTarget>(`SELECT t.id,t.session_id,s.user_id FROM public.refresh_tokens t
    JOIN public.sessions s ON s.id=t.session_id WHERE t.token_hash=$1`, [hash])).rows[0];
}

async function rotateSession(database: Database, input: RefreshMaterial & { oldHash: string }, notice: PrepareSecurityNotice): Promise<SessionState> {
  const target = await targetForHash(database, input.oldHash);
  if (!target) return { error: 'INVALID_SESSION' };
  return database.transaction(async client => {
    const { user, session } = await lockState(client, target.user_id, target.session_id);
    const token = (await client.query<RefreshRow>('SELECT * FROM public.refresh_tokens WHERE id=$1 FOR UPDATE', [target.id])).rows[0];
    if (!token || !session || !user) return { error: 'INVALID_SESSION' };
    if (token.used_at || token.revoked_at) {
      await revokeSessionFamily(client, user, session.id, 'refresh_replay', notice);
      return { error: 'REFRESH_REPLAY' };
    }
    if (!session.live || session.revoked_at || !sessionAllowed(user, session)) {
      await revokeSessionFamily(client, user, session.id, 'invalid_session', notice);
      return { error: 'INVALID_SESSION' };
    }
    const consumed = await client.query(`UPDATE public.refresh_tokens SET used_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND used_at IS NULL RETURNING id`, [token.id]);
    if (!consumed.rows.length) { await revokeSessionFamily(client, user, session.id, 'invalid_session', notice); return { error: 'INVALID_SESSION' }; }
    const inserted = await client.query(`INSERT INTO public.refresh_tokens(id,session_id,parent_token_id,token_hash,expires_at)
      SELECT $1,id,$3,$4,expires_at FROM public.sessions WHERE id=$2 AND expires_at>clock_timestamp() RETURNING id`,
    [input.refreshId, session.id, token.id, input.refreshHash]);
    if (!inserted.rows.length) { await revokeSessionFamily(client, user, session.id, 'invalid_session', notice); return { error: 'INVALID_SESSION' }; }
    return { user, sessionId: session.id, expiresAt: session.expires_at };
  });
}

async function logoutSession(database: Database, hash: string) {
  const target = await targetForHash(database, hash);
  if (!target) return;
  await database.transaction(async client => {
    const { user } = await lockState(client, target.user_id, target.session_id);
    if (user) await revokeSessionFamily(client, user, target.session_id, 'logout', () => undefined);
  });
}

async function logoutAll(database: Database, sub: string, sid: string, notice: PrepareSecurityNotice) {
  await database.transaction(async client => {
    const { user, session } = await lockState(client, sub, sid);
    if (!user || !session?.live || session.revoked_at || !sessionAllowed(user, session)) throw new SessionError();
    await revokeUserSessions(client, user, notice);
  });
}

export function refreshRepository(database: Database | undefined, notice: PrepareSecurityNotice = () => undefined) {
  return { rotate: safe(database, (db, input: RefreshMaterial & { oldHash: string }) => rotateSession(db, input, notice)),
    logout: safe(database, logoutSession), logoutAll: safe(database, (db, sub: string, sid: string) => logoutAll(db, sub, sid, notice)) };
}
