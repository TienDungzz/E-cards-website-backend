import type { UserRow, WebauthnPolicy } from '../../../types/auth.js';
import type { SetupRequest, ResetInput } from '../../../types/mfa-setup.js';
import { SessionError } from '../../../utils/auth/errors.js';
import { hashToken } from '../../../utils/auth/tokens.js';

export function resetPayloadHash(targetId: string, input: ResetInput) {
  return hashToken(JSON.stringify({ action: 'mfa.reset', target_id: targetId, ticket: input.ticket, reason: input.reason }));
}

export function assertResetPolicy(actor: UserRow, target: UserRow) {
  if (actor.id === target.id || !['staff', 'admin'].includes(actor.role) ||
    (target.role === 'admin' && actor.role !== 'admin') || target.status !== 'active' || !target.email_verified_at || !target.mfa_enabled) {
    throw new SessionError('FORBIDDEN', 403);
  }
}

export function validSetup(request: SetupRequest | undefined, user: UserRow | undefined, origin: string | undefined, policy: WebauthnPolicy): request is SetupRequest {
  return Boolean(request && user && request.live && !request.used_at && !request.revoked_at && request.attempts < 5 &&
    user.status === 'active' && user.email_verified_at && user.mfa_enabled && request.auth_role === user.role &&
    request.identity_version === user.mfa_version && request.expected_origin === origin && request.rp_id === policy.rpId &&
    user.mfa_state === (request.purpose === 'bootstrap' ? 'bootstrap_pending' : 'recovery_pending'));
}
