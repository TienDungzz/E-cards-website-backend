import type { Database } from '../../types.js';
import type { UserRow, SessionRow, SessionInput, SessionState, ActiveUser } from '../../types/auth.js';
import { requiredRow } from '../../infrastructure/database.js';
import { SessionError } from '../../utils/auth/errors.js';
import { writeSecurityAudit } from '../security-audit.js';

export function customerAllowed(user: UserRow | undefined): user is UserRow & { role: 'customer'; mfa_enabled: false; email_verified_at: Date; status: 'active' } {
  return user?.status === 'active' && user.mfa_state === 'active' && user.role === 'customer' && !user.mfa_enabled && Boolean(user.email_verified_at);
}

export function sessionAllowed(user: UserRow | undefined, session: SessionRow | undefined) {
  if (!user || !session || user.status !== 'active' || user.mfa_state !== 'active' || !user.email_verified_at || session.auth_role !== user.role) return false;
  if (customerAllowed(user)) return session.mfa_verified_at == null;
  return user.mfa_enabled && Boolean(session.mfa_verified_at) && session.passkey_active === true;
}

async function createSession(database: Database, input: SessionInput): Promise<SessionState> {
  return database.transaction(async client => {
    const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [input.userId])).rows[0];
    if (!customerAllowed(user) || user.password_hash !== input.passwordHash) return { error: 'INVALID_CREDENTIALS' };
    const { rows } = await client.query<{ expires_at: Date }>(`INSERT INTO public.sessions(id,user_id,auth_role,expires_at)
      VALUES($1,$2,'customer',clock_timestamp()+interval '7 days') RETURNING expires_at`, [input.sessionId, input.userId]);
    await client.query(`INSERT INTO public.refresh_tokens(id,session_id,token_hash,expires_at)
      SELECT $1,id,$3,expires_at FROM public.sessions WHERE id=$2`, [input.refreshId, input.sessionId, input.refreshHash]);
    await writeSecurityAudit(client, user.id, user.id, 'auth.session_created', { session_id: input.sessionId, method: 'password', role: user.role });
    return { user, sessionId: input.sessionId, expiresAt: requiredRow(rows).expires_at };
  });
}

async function activeSession(database: Database, sub: string, sid: string) {
  return (await database.query<ActiveUser>(`SELECT u.id,u.email,u.display_name,u.role,u.email_verified_at,s.mfa_verified_at FROM public.sessions s
    JOIN public.users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND s.revoked_at IS NULL AND u.mfa_state='active'
    AND s.expires_at>clock_timestamp() AND u.status='active' AND u.email_verified_at IS NOT NULL
    AND s.auth_role=u.role AND ((u.role='customer' AND u.mfa_enabled=false AND s.mfa_verified_at IS NULL)
      OR (u.mfa_enabled=true AND s.mfa_verified_at<=clock_timestamp() AND EXISTS
        (SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=u.id AND c.revoked_at IS NULL)))`, [sid, sub])).rows[0];
}

export function safe<Args extends unknown[], Result>(database: Database | undefined, operation: (database: Database, ...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    try {
      if (!database) throw new Error();
      return await operation(database, ...args);
    } catch (error) {
      if (error instanceof SessionError) throw error;
      throw Object.assign(new Error('Session store unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    }
  };
}

export function sessionRepository(database: Database | undefined) {
  return {
    findUser: safe(database, async (db, email: string) => (await db.query<UserRow>('SELECT * FROM public.users WHERE email=$1', [email])).rows[0]),
    create: safe(database, createSession), active: safe(database, activeSession)
  };
}
