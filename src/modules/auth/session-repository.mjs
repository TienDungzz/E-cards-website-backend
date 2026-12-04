import { SessionError } from './session-errors.mjs';

export function customerAllowed(user) {
  return user?.status === 'active' && user.role === 'customer' && !user.mfa_enabled && Boolean(user.email_verified_at);
}

async function createSession(database, input) {
  return database.transaction(async client => {
    const user = (await client.query('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [input.userId])).rows[0];
    if (!customerAllowed(user) || user.password_hash !== input.passwordHash) return { error: 'INVALID_CREDENTIALS' };
    const { rows } = await client.query(`INSERT INTO public.sessions(id,user_id,auth_role,expires_at)
      VALUES($1,$2,'customer',clock_timestamp()+interval '7 days') RETURNING expires_at`, [input.sessionId, input.userId]);
    await client.query(`INSERT INTO public.refresh_tokens(id,session_id,token_hash,expires_at)
      SELECT $1,id,$3,expires_at FROM public.sessions WHERE id=$2`, [input.refreshId, input.sessionId, input.refreshHash]);
    return { user, sessionId: input.sessionId, expiresAt: rows[0].expires_at };
  });
}

async function activeSession(database, sub, sid) {
  return (await database.query(`SELECT u.id,u.email,u.display_name,u.role,u.email_verified_at,s.mfa_verified_at FROM public.sessions s
    JOIN public.users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND s.revoked_at IS NULL
    AND s.expires_at>clock_timestamp() AND u.status='active' AND u.email_verified_at IS NOT NULL
    AND u.role='customer' AND s.auth_role=u.role AND u.mfa_enabled=false`, [sid, sub])).rows[0];
}

export function safe(database, operation) {
  return async (...args) => {
    try {
      if (!database) throw new Error();
      return await operation(database, ...args);
    } catch (error) {
      if (error instanceof SessionError) throw error;
      throw Object.assign(new Error('Session store unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    }
  };
}

export function sessionRepository(database) {
  return {
    findUser: safe(database, async (db, email) => (await db.query('SELECT * FROM public.users WHERE email=$1', [email])).rows[0]),
    create: safe(database, createSession), active: safe(database, activeSession)
  };
}
