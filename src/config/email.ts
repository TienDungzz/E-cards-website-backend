import type { EnvironmentValues, Environment } from '../types.js';
import type { EmailProvider, EmailSettings } from '../types/email.js';
import { secretValue } from '../infrastructure/secrets.js';

const providerSecrets: Readonly<Record<EmailProvider, string>> = Object.freeze({
  sendgrid: 'SENDGRID_API_KEY',
  resend: 'RESEND_API_KEY'
});

function isEmailProvider(value: string): value is EmailProvider {
  return Object.hasOwn(providerSecrets, value);
}

export function emailSettings(env: EnvironmentValues, environment: Environment): EmailSettings {
  const provider = env.EMAIL_PROVIDER || 'disabled';
  if (provider === 'disabled') return Object.freeze({ enabled: false });
  if (!isEmailProvider(provider)) throw new Error('EMAIL_PROVIDER is invalid.');
  const apiKey = secretValue(env, providerSecrets[provider]);
  const payloadKey = secretValue(env, 'EMAIL_PAYLOAD_KEY');
  const from = env.EMAIL_FROM_ADDRESS;
  if (!apiKey || !payloadKey || !/^[A-Za-z0-9+/]{43}=$/.test(payloadKey) || Buffer.from(payloadKey, 'base64').length !== 32) {
    throw new Error('Email provider credentials and a 32-byte base64 payload key are required.');
  }
  if (!from || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) throw new Error('EMAIL_FROM_ADDRESS is invalid.');
  let url;
  try { url = new URL(env.EMAIL_ACTION_BASE_URL || ''); } catch { throw new Error('EMAIL_ACTION_BASE_URL is invalid.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && ['local', 'test'].includes(environment)))) {
    throw new Error('Email action origin must use HTTPS, except local development.');
  }
  return Object.freeze({ enabled: true, provider, apiKey, payloadKey, from, actionOrigin: url.origin });
}
