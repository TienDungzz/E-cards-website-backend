import type { EnvironmentValues } from '../types.js';
import { secretValue } from '../infrastructure/secrets.js';

export function reauthSecret(env: EnvironmentValues) {
  const secret = secretValue(env, 'REAUTH_BINDING_SECRET');
  if (secret && secret.length < 32) throw new Error('REAUTH_BINDING_SECRET must contain at least 32 characters.');
  return secret;
}
