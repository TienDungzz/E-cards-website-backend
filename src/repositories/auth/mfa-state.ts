import type { QueryClient } from '../../types.js';
import type { Identity, UserRow, SessionRow } from '../../types/auth.js';
import { SessionError } from '../../utils/auth/errors.js';
import { sessionAllowed } from './sessions.js';

export async function lockSupportUsers(client: QueryClient, identity: Identity, targetId: string) {
  const { rows } = await client.query<UserRow>('SELECT * FROM public.users WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [[identity.sub, targetId]]);
  const actor = rows.find(user => user.id === identity.sub), target = rows.find(user => user.id === targetId);
  const session = (await client.query<SessionRow>(`SELECT s.*,expires_at>clock_timestamp() AS live,
    EXISTS(SELECT 1 FROM public.webauthn_credentials c WHERE c.id=s.mfa_credential_id AND c.user_id=s.user_id AND c.revoked_at IS NULL) AS passkey_active
    FROM public.sessions s WHERE id=$1 AND user_id=$2 FOR UPDATE`, [identity.sid, identity.sub])).rows[0];
  if (!actor || !target || !session?.live || session.revoked_at || !session.mfa_verified_at || !sessionAllowed(actor, session)) {
    throw new SessionError();
  }
  return { actor, target, session };
}

export async function writeMfaAudit(client: QueryClient, actorId: string | null, targetId: string, action: string, metadata: Record<string, unknown>) {
  await client.query(`INSERT INTO public.audit_logs(id,actor_user_id,action,target_type,target_id,safe_metadata)
    VALUES(gen_random_uuid(),$1,$2,'user',$3,$4)`, [actorId, action, targetId, metadata]);
}
