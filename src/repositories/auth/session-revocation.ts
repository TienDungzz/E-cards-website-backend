import type { QueryClient } from '../../types.js';
import type { UserRow } from '../../types/auth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { writeSecurityAudit } from '../security-audit.js';
import { queueSecurityNotice } from '../security-notification.js';

export async function revokeSessionFamily(client: QueryClient, user: UserRow, sid: string,
  reason: 'owner' | 'logout' | 'refresh_replay' | 'invalid_session', notice: PrepareSecurityNotice) {
  const changed = await client.query(`UPDATE public.sessions SET revoked_at=clock_timestamp()
    WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id`, [sid, user.id]);
  if (!changed.rows.length) return false;
  const notification = reason === 'owner' || reason === 'refresh_replay'
    ? await queueSecurityNotice(client, user, reason === 'owner' ? 'session_revoked' : 'refresh_replay', notice) : 'not_requested';
  await writeSecurityAudit(client, user.id, user.id, 'auth.session_revoked', { session_id: sid, reason, notification_status: notification });
  return true;
}

export async function revokeUserSessions(client: QueryClient, user: UserRow, notice: PrepareSecurityNotice) {
  const changed = await client.query(`UPDATE public.sessions SET revoked_at=clock_timestamp()
    WHERE user_id=$1 AND revoked_at IS NULL RETURNING id`, [user.id]);
  if (!changed.rows.length) return;
  const notification = await queueSecurityNotice(client, user, 'sessions_revoked', notice);
  await writeSecurityAudit(client, user.id, user.id, 'auth.sessions_revoked', { count: changed.rows.length, reason: 'owner', notification_status: notification });
}
