import type { Database } from '../../types.js';
import type { UserRow, WebauthnPolicy } from '../../types/auth.js';
import type { OperationsSetup } from '../../types/mfa-setup.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { SessionError } from '../../utils/auth/errors.js';
import { issueSetup } from './mfa-issue.js';

export async function issueOperationsSetup(database: Database, input: OperationsSetup, policy: WebauthnPolicy,
  origin: string, notice: PrepareSecurityNotice, persist: (result: Awaited<ReturnType<typeof issueSetup>>) => void = () => {}) {
  return database.transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ecards-mfa-operations'))");
    const user = (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [input.user_id])).rows[0];
    if (!user || user.status !== 'active' || !user.email_verified_at) throw new SessionError('MFA_SETUP_REJECTED', 403);
    if (input.purpose === 'bootstrap') {
      const admins = await client.query("SELECT id FROM public.users WHERE role='admin' LIMIT 1");
      const history = await client.query('SELECT id FROM public.webauthn_credentials WHERE user_id=$1 LIMIT 1', [user.id]);
      if (admins.rows.length || history.rows.length || user.role !== 'customer' || user.mfa_enabled || input.reason !== 'initial_admin') {
        throw new SessionError('MFA_SETUP_REJECTED', 403);
      }
    } else if (user.role !== 'admin' || !user.mfa_enabled || input.reason === 'initial_admin') {
      throw new SessionError('MFA_SETUP_REJECTED', 403);
    } else {
      const alternative = await client.query(`SELECT id FROM public.users u WHERE role='admin' AND id<>$1 AND status='active'
        AND mfa_state='active' AND mfa_enabled AND email_verified_at IS NOT NULL AND EXISTS
        (SELECT 1 FROM public.webauthn_credentials c WHERE c.user_id=u.id AND c.revoked_at IS NULL AND c.rp_id=$2) LIMIT 1`, [user.id, policy.rpId]);
      if (alternative.rows.length) throw new SessionError('MFA_SETUP_REJECTED', 403);
    }
    const result = await issueSetup(client, user, input.purpose, {
      actor_user_id: null, operator_reference: input.operator_reference, ticket: input.ticket, reason: input.reason
    }, policy, origin, notice);
    persist(result);
    return result;
  });
}
