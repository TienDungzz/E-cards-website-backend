import { generateKeyPairSync } from 'node:crypto';
import { sessionSettings } from '../../src/modules/auth/session-config.mjs';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
export const authEnv = { AUTH_ENABLED: 'true', AUTH_ALLOWED_ORIGINS: 'http://localhost:5173',
  AUTH_PRIVATE_KEY: pair.privateKey, AUTH_PUBLIC_KEY: pair.publicKey };
export const authSettings = sessionSettings(authEnv, 'test');
