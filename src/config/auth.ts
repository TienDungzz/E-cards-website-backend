import type { EnvironmentValues, Environment } from '../types.js';
import type { AuthSettings } from '../types/auth.js';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { secretValue } from '../infrastructure/secrets.js';
import { webauthnSettings } from './webauthn.js';

export function authOrigins(env: EnvironmentValues, environment: Environment) {
  const local = ['local', 'test'].includes(environment);
  const origins = [...new Set((env.AUTH_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean))];
  if (!origins.length || origins.length > 10) throw new Error('AUTH_ALLOWED_ORIGINS is required.');
  for (const origin of origins) {
    let url;
    try { url = new URL(origin); } catch { throw new Error('Auth origin is invalid.'); }
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== origin || url.username || url.password || (url.protocol !== 'https:' && !(local && loopback && url.protocol === 'http:'))) {
      throw new Error('Auth origins require exact HTTPS origins, except local development.');
    }
  }
  return origins;
}

export function sessionSettings(env: EnvironmentValues, environment: Environment): AuthSettings {
  if (!['true', 'false', undefined, ''].includes(env.AUTH_ENABLED)) throw new Error('AUTH_ENABLED is invalid.');
  if (env.AUTH_ENABLED !== 'true') return Object.freeze({ enabled: false });
  const local = ['local', 'test'].includes(environment), origins = authOrigins(env, environment);
  let privateKey, publicKey;
  try {
    privateKey = createPrivateKey(secretValue(env, 'AUTH_PRIVATE_KEY') || '');
    publicKey = createPublicKey(secretValue(env, 'AUTH_PUBLIC_KEY') || '');
    const derived = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
    if (privateKey.asymmetricKeyType !== 'rsa' || (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
      !derived.equals(publicKey.export({ type: 'spki', format: 'der' }))) throw new Error();
  } catch { throw new Error('Auth requires a matching RSA private/public key pair of at least 2048 bits.'); }
  const kid = env.AUTH_KEY_ID || `ecards-${environment}-v1`;
  const issuer = env.AUTH_ISSUER || `urn:ecards:${environment}`;
  const audience = env.AUTH_AUDIENCE || 'ecards-frontend';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(kid) || issuer.length > 200 || audience.length > 200) throw new Error('Auth key ID/issuer/audience is invalid.');
  return Object.freeze({ enabled: true, privateKey, publicKey, origins, kid, issuer, audience, secureCookie: !local,
    cookieName: local ? 'ecards_refresh' : '__Host-ecards_refresh', webauthn: webauthnSettings(env, origins) });
}
