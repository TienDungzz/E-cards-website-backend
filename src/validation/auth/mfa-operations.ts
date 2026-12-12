import type { OperationsSetup } from '../../types/mfa-setup.js';
import { uuidPattern } from '../../utils/auth/jwt.js';

export function parseOperationsSetup(value: unknown): OperationsSetup & { origin: string } {
  if (typeof value !== 'object' || value === null || Object.keys(value).sort().join(',') !== 'operator_reference,origin,purpose,reason,ticket,user_id' ||
    !('user_id' in value) || typeof value.user_id !== 'string' || !uuidPattern.test(value.user_id) ||
    !('purpose' in value) || (value.purpose !== 'bootstrap' && value.purpose !== 'recovery') ||
    !('operator_reference' in value) || typeof value.operator_reference !== 'string' || !/^[A-Za-z0-9_:-]{3,80}$/.test(value.operator_reference) ||
    !('ticket' in value) || typeof value.ticket !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(value.ticket) ||
    !('reason' in value) || (value.reason !== 'initial_admin' && value.reason !== 'lost_device' && value.reason !== 'device_replacement') ||
    !('origin' in value) || typeof value.origin !== 'string') throw new Error('Invalid MFA operations input.');
  if ((value.purpose === 'bootstrap') !== (value.reason === 'initial_admin')) throw new Error('MFA operations purpose and reason conflict.');
  return { user_id: value.user_id, purpose: value.purpose, operator_reference: value.operator_reference,
    ticket: value.ticket, reason: value.reason, origin: value.origin };
}
