import { SessionError } from './session-errors.mjs';
import { sessionAllowed, safe } from './session-repository.mjs';

async function revoke(client, sid) {
  await client.query('UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1', [sid]);
  await client.query('UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE session_id=$1', [sid]);
}

async function lockState(client, userId, sid) {
  const user = (await client.query('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
  const session = (await client.query(`SELECT s.*,expires_at>clock_timestamp() AS live,
    EXISTS(SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=s.user_id AND c.revoked_at IS NULL) AS passkey_active FROM public.sessions s
    WHERE id=$1 AND user_id=$2 FOR UPDATE`, [sid, userId])).rows[0];
  return { user, session };
}

async function targetForHash(database, hash) {
  return (await database.query(`SELECT t.id,t.session_id,s.user_id FROM public.refresh_tokens t
    JOIN public.sessions s ON s.id=t.session_id WHERE t.token_hash=$1`, [hash])).rows[0];
}

async function rotateSession(database, input) {
  const target = await targetForHash(database, input.oldHash);
  if (!target) return { error: 'INVALID_SESSION' };
  return database.transaction(async client => {
    const { user, session } = await lockState(client, target.user_id, target.session_id);
    const token = (await client.query('SELECT * FROM public.refresh_tokens WHERE id=$1 FOR UPDATE', [target.id])).rows[0];
    if (token.used_at || token.revoked_at) {
      await revoke(client, session.id);
      return { error: 'REFRESH_REPLAY' };
    }
    if (!session.live || session.revoked_at || !sessionAllowed(user, session)) {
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

async function logoutSession(database, hash) {
  const target = await targetForHash(database, hash);
  if (!target) return;
  await database.transaction(async client => {
    await lockState(client, target.user_id, target.session_id);
    await revoke(client, target.session_id);
  });
}

async function logoutAll(database, sub, sid) {
  await database.transaction(async client => {
    const { user, session } = await lockState(client, sub, sid);
    if (!session?.live || session.revoked_at || !sessionAllowed(user, session)) throw new SessionError();
    await client.query('UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=$1', [sub]);
    await client.query(`UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=$1)`, [sub]);
  });
}

export function refreshRepository(database) {
  return { rotate: safe(database, rotateSession), logout: safe(database, logoutSession), logoutAll: safe(database, logoutAll) };
}
