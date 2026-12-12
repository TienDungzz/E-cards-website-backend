import type { Database, AppConfig } from '../../types.js';
import type { Identity } from '../../types/auth.js';
import type { ReauthIntent, ReauthVerification } from '../../types/reauth.js';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { SessionError } from '../../utils/auth/errors.js';
import { verifyPassword } from '../../utils/auth/passwords.js';
import { reauthOptions } from '../../repositories/auth/reauth-options.js';
import { readReauthProof } from '../../repositories/auth/reauth-proof.js';
import { verifyReauth } from '../../repositories/auth/reauth-verification.js';
import { bindingKeyId, reauthBinding, reauthMethod } from './reauth-policy.js';
import { authenticationProof } from './mfa/proof.js';

export function reauthContext(database: Database | undefined, config: AppConfig, origin: string | undefined) {
  if (!database || !config.reauthBindingSecret || !config.auth.enabled) throw Object.assign(new Error('Reauth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  if (!origin || !config.auth.origins.includes(origin)) throw new SessionError('CSRF_REJECTED', 403);
  const webauthn = config.auth.webauthn;
  return { database, secret: config.reauthBindingSecret, origin,
    policy: webauthn.enabled && webauthn.origins.includes(origin) ? webauthn : undefined };
}

export function reauthService(database: Database | undefined, config: AppConfig) {
  return {
    async options(identity: Identity, intent: ReauthIntent, origin: string | undefined) {
      const ctx = reauthContext(database, config, origin);
      return reauthOptions(ctx.database, identity, intent, { origin: ctx.origin, rpId: ctx.policy?.rpId,
        bind: (input, version) => reauthBinding(input, version, ctx.secret), method: reauthMethod,
        create: async (credentials, method) => {
          if (method === 'password') return undefined;
          if (!ctx.policy || !credentials.length) throw new SessionError('MFA_REQUIRED', 403);
          return generateAuthenticationOptions({ rpID: ctx.policy.rpId, userVerification: 'required', timeout: 60000,
            allowCredentials: credentials.map(c => ({ id: c.credential_id })) });
        } });
    },
    async verify(identity: Identity, input: ReauthVerification, origin: string | undefined) {
      const ctx = reauthContext(database, config, origin), snapshot = await readReauthProof(ctx.database, identity, input);
      const passwordValid = snapshot.row?.method === 'password' && snapshot.row.live && !snapshot.row.consumed_at && snapshot.row.attempts < 5 &&
        snapshot.row.binding_key_id === bindingKeyId(ctx.secret) && await verifyPassword(input.password, snapshot.user?.password_hash);
      const result = await verifyReauth(ctx.database, identity, input, ctx.origin, bindingKeyId(ctx.secret), config.auth, snapshot.user, passwordValid, authenticationProof);
      if ('error' in result) throw new SessionError('REAUTH_VERIFICATION_FAILED');
      return result;
    }
  };
}
