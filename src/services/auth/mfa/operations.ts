import type { Database } from '../../../types.js';
import type { WebauthnSettings } from '../../../types/auth.js';
import type { EmailSettings } from '../../../types/email.js';
import type { SetupIssued } from '../../../types/mfa-setup.js';
import { parseOperationsSetup } from '../../../validation/auth/mfa-operations.js';
import { issueOperationsSetup } from '../../../repositories/auth/mfa-operations.js';
import { securityNotice } from '../../security-notification.js';

export async function provisionMfaSetup(database: Database, raw: unknown, policy: WebauthnSettings,
  email: EmailSettings, persist: (result: SetupIssued) => void = () => {}) {
  const input = parseOperationsSetup(raw);
  if (!policy.enabled || !policy.origins.includes(input.origin)) throw new Error('MFA operations origin is not configured.');
  return issueOperationsSetup(database, input, policy, input.origin, securityNotice(email), persist);
}
