import type { Database } from '../../../types.js';
import type { AuthSettings } from '../../../types/auth.js';
import type { EmailSettings } from '../../../types/email.js';
import type { SetupCapability, SetupOptionsInput, SetupVerification } from '../../../types/mfa-setup.js';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { SessionError } from '../../../utils/auth/errors.js';
import { verifyPassword } from '../../../utils/auth/passwords.js';
import { enrollmentPolicy } from './enrollment-policy.js';
import { validSetup } from './setup-policy.js';
import { registrationProof } from './enrollment-verification.js';
import { readSetup, setupStatus } from '../../../repositories/auth/mfa-setup.js';
import { setupOptions } from '../../../repositories/auth/mfa-setup-options.js';
import { verifySetup } from '../../../repositories/auth/mfa-setup-verification.js';
import { securityNotice } from '../../security-notification.js';

function unwrap<Result extends object>(result: Result) {
  if ('error' in result) throw new SessionError('MFA_SETUP_INVALID');
  return result;
}

export function setupService(database: Database | undefined, settings: AuthSettings, email: EmailSettings) {
  const store = () => {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    return database;
  };
  return {
    async status(input: SetupCapability, origin: string | undefined) {
      return unwrap(await setupStatus(store(), input, enrollmentPolicy(settings, origin), origin, validSetup));
    },
    async options(input: SetupOptionsInput, origin: string | undefined) {
      const db = store(), policy = enrollmentPolicy(settings, origin), snapshot = await readSetup(db, input);
      const valid = validSetup(snapshot.request, snapshot.user, origin, policy);
      const matches = valid && await verifyPassword(input.password, snapshot.user?.password_hash);
      return unwrap(await setupOptions(db, input, policy, origin, snapshot.user, matches, validSetup, user => generateRegistrationOptions({
        rpName: 'E-cards', rpID: policy.rpId, userID: new Uint8Array(Buffer.from(user.id)), userName: user.email,
        userDisplayName: user.display_name || user.email, timeout: 60000, attestationType: 'none', supportedAlgorithmIDs: [-7, -257],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }
      })));
    },
    async verify(input: SetupVerification, origin: string | undefined) {
      return unwrap(await verifySetup(store(), input, enrollmentPolicy(settings, origin), origin, validSetup, registrationProof, securityNotice(email)));
    }
  };
}
