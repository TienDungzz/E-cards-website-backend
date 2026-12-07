import type { Database, AppConfig } from '../../types.js';
import type { Identity, EnrollmentVerification } from '../../types/auth.js';
import type { CredentialOptionsInput, PasswordChangeInput, ReauthConsumer } from '../../types/reauth.js';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { SessionError } from '../../utils/auth/errors.js';
import { hashPassword } from '../../utils/auth/passwords.js';
import { credentialOptions } from '../../repositories/auth/credential-options.js';
import { verifyCredentialEnrollment } from '../../repositories/auth/credential-verification.js';
import { listCredentials, revokeCredential } from '../../repositories/auth/credentials.js';
import { authorizePasswordChange, changePassword } from '../../repositories/auth/password-change.js';
import { securityNotice } from '../security-notification.js';
import { reauthContext } from './reauth.js';
import { reauthBinding } from './reauth-policy.js';
import { registrationProof } from './mfa/enrollment-verification.js';
import { enrollmentPolicy } from './mfa/enrollment-policy.js';

export function credentialService(database: Database | undefined, config: AppConfig) {
  const consumer = (origin: string | undefined) => {
    const ctx = reauthContext(database, config, origin);
    const policy: ReauthConsumer = { origin: ctx.origin, rpId: ctx.policy?.rpId,
      bind: (intent, version) => reauthBinding(intent, version, ctx.secret) };
    return { ...ctx, binding: policy };
  };
  return {
    async list(identity: Identity) {
      if (!database || !config.auth.enabled || !config.auth.webauthn.enabled) throw new SessionError('MFA_UNAVAILABLE', 403);
      return listCredentials(database, identity, config.auth.webauthn.rpId);
    },
    async options(identity: Identity, input: CredentialOptionsInput, token: string | undefined, origin: string | undefined) {
      const ctx = consumer(origin), policy = enrollmentPolicy(config.auth, origin);
      return credentialOptions(ctx.database, identity, input, token, ctx.binding, (user, credentials) => generateRegistrationOptions({
        rpName: 'E-cards', rpID: policy.rpId, userID: new Uint8Array(Buffer.from(user.id)), userName: user.email,
        userDisplayName: user.display_name || user.email, timeout: 60000, attestationType: 'none', supportedAlgorithmIDs: [-7, -257],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, excludeCredentials: credentials.map(c => ({ id: c.credential_id }))
      }));
    },
    async verify(identity: Identity, input: EnrollmentVerification, token: string | undefined, origin: string | undefined) {
      const ctx = consumer(origin);
      const result = await verifyCredentialEnrollment(ctx.database, identity, input, token, ctx.binding, registrationProof, securityNotice(config.email));
      if ('error' in result) throw new SessionError('MFA_VERIFICATION_FAILED');
      return result;
    },
    async revoke(identity: Identity, id: string, version: string, token: string | undefined, origin: string | undefined) {
      const ctx = consumer(origin);
      await revokeCredential(ctx.database, identity, id, version, token, ctx.binding, securityNotice(config.email));
    },
    async password(identity: Identity, input: PasswordChangeInput, token: string | undefined, origin: string | undefined) {
      const ctx = consumer(origin);
      await authorizePasswordChange(ctx.database, identity, input, token, ctx.binding);
      const encoded = await hashPassword(input.password);
      await changePassword(ctx.database, identity, input, encoded, token, ctx.binding, securityNotice(config.email));
    }
  };
}
