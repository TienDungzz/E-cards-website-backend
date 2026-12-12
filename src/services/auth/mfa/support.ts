import type { Database } from '../../../types.js';
import type { AuthSettings, Identity } from '../../../types/auth.js';
import type { EmailSettings } from '../../../types/email.js';
import type { ResetInput, ResetVerification } from '../../../types/mfa-setup.js';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { SessionError } from '../../../utils/auth/errors.js';
import { supportOptions } from '../../../repositories/auth/mfa-support.js';
import { verifySupport } from '../../../repositories/auth/mfa-support-verification.js';
import { enrollmentPolicy } from './enrollment-policy.js';
import { resetPayloadHash, assertResetPolicy } from './setup-policy.js';
import { authenticationProof } from './proof.js';
import { securityNotice } from '../../security-notification.js';

export function supportService(database: Database | undefined, settings: AuthSettings, email: EmailSettings) {
  const store = () => {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    return database;
  };
  return {
    async options(identity: Identity, targetId: string, input: ResetInput, origin: string | undefined) {
      const policy = enrollmentPolicy(settings, origin);
      return supportOptions(store(), identity, targetId, resetPayloadHash(targetId, input), policy, origin || '', assertResetPolicy,
        credentials => generateAuthenticationOptions({ rpID: policy.rpId, timeout: 60000, userVerification: 'required',
          allowCredentials: credentials.map(c => ({ id: c.credential_id })) }));
    },
    async reset(identity: Identity, targetId: string, input: ResetVerification, origin: string | undefined) {
      const policy = enrollmentPolicy(settings, origin);
      const result = await verifySupport(store(), identity, targetId, input, resetPayloadHash(targetId, input), policy,
        origin || '', settings, assertResetPolicy, authenticationProof, securityNotice(email));
      if ('error' in result) throw new SessionError('MFA_VERIFICATION_FAILED');
      return result;
    }
  };
}
