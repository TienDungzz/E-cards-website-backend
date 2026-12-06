import type { Database, QueryClient } from '../../types.js';
import type { UserRow, SessionRow, RefreshRow, RefreshTarget, RefreshMaterial, SessionState } from '../../types/auth.js';
import { SessionError } from '../../utils/auth/errors.js';
import { sessionAllowed, safe } from './sessions.js';

async function revoke(client: QueryClient, sid: string) {
  await client.query('UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1', [sid]);
  await client.query('UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE session_id=$1', [sid]);
}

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

async function rotateSession(database: Database, input: RefreshMaterial & { oldHash: string }): Promise<SessionState> {
  const target = await targetForHash(database, input.oldHash);
  if (!target) return { error: 'INVALID_SESSION' };
  return database.transaction(async client => {
    const { user, session } = await lockState(client, target.user_id, target.session_id);
    const token = (await client.query<RefreshRow>('SELECT * FROM public.refresh_tokens WHERE id=$1 FOR UPDATE', [target.id])).rows[0];
    if (!token || !session) return { error: 'INVALID_SESSION' };
    if (token.used_at || token.revoked_at) {
      await revoke(client, session.id);
      return { error: 'REFRESH_REPLAY' };
    }
    if (!user || !session.live || session.revoked_at || !sessionAllowed(user, session)) {
      await revoke(client, session.id);
      return { error: 'INVALID_SESSION' };
    }
    const consumed = await client.query(`UPDATE public.refresh_tokens SET used_at=clock_timestamp()
      WHERE id=$1 AND expires_at>clock_timestamp() AND used_at IS NULL RETURNING id`, [token.id]);
    if (!consumed.rows.length) { await revoke(client, session.id); return { error: 'INVALID_SESSION' }; }
    const inserted = await client.query(`INSERT INTO public.refresh_tokens(id,session_id,parent_token_id,token_hash,expires_at)
      SELECT $1,id,$3,$4,expires_at FROM public.sessions WHERE id=$2 AND expires_at>clock_timestamp() RETURNING id`,
    [input.refreshId, session.id, token.id, input.refreshHash]);
    if (!inserted.rows.length) { await revoke(client, session.id); return { error: 'INVALID_SESSION' }; }
    return { user, sessionId: session.id, expiresAt: session.expires_at };
  });
}

async function logoutSession(database: Database, hash: string) {
  const target = await targetForHash(database, hash);
  if (!target) return;
  await database.transaction(async client => {
    await lockState(client, target.user_id, target.session_id);
    await revoke(client, target.session_id);
  });
}

async function logoutAll(database: Database, sub: string, sid: string) {
  await database.transaction(async client => {
    const { user, session } = await lockState(client, sub, sid);
    if (!session?.live || session.revoked_at || !sessionAllowed(user, session)) throw new SessionError();
    await client.query('UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=$1', [sub]);
    await client.query(`UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=$1)`, [sub]);
  });
}

export function refreshRepository(database: Database | undefined) {
  return { rotate: safe(database, rotateSession), logout: safe(database, logoutSession), logoutAll: safe(database, logoutAll) };
}
