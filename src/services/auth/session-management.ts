import type { Database } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { EmailSettings } from '../../types/email.js';
import type { SessionListQuery } from '../../types/session-management.js';
import { safe } from '../../repositories/auth/sessions.js';
import { listUserSessions, revokeUserSession } from '../../repositories/auth/session-management.js';
import { securityNotice } from '../security-notification.js';
import { sessionCursor, encodeSessionCursor } from '../../utils/auth/session-cursor.js';

export function sessionManagementService(database: Database | undefined, email: EmailSettings) {
  const list = safe(database, listUserSessions), revoke = safe(database, revokeUserSession);
  return {
    async list(identity: Identity, query: SessionListQuery) {
      const limit = Number(query.limit || 20), rows = await list(identity, limit, sessionCursor(query.cursor));
      const data = rows.slice(0, limit), last = data.at(-1);
      return { data, meta: { next_cursor: rows.length > limit && last ? encodeSessionCursor(last.id) : null } };
    },
    async revoke(identity: Identity, sid: string) { await revoke(identity, sid, securityNotice(email)); }
  };
}
