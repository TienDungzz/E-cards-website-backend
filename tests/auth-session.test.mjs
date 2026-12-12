import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { SignJWT } from 'jose';
import { authSettings, authEnv } from './helpers/auth-settings.mjs';
import { sessionSettings } from '../dist/config/auth.js';
import { jwtCodec } from '../dist/utils/auth/jwt.js';
import { buildApp } from '../dist/app.js';
import { loadConfig } from '../dist/config/index.js';

test('JWT validates signature algorithm issuer audience lifetime type kid and ID claims', async () => {
  const codec = jwtCodec(authSettings);
  const result = await codec.sign(randomUUID(), randomUUID(), new Date(Date.now() + 86400000));
  const claims = await codec.verify(result.access_token);
  assert.equal(result.expires_in, 600);
  assert.equal(claims.role, undefined);
  const header = { alg: 'RS256', typ: 'ecards-access+jwt', kid: authSettings.kid };
  const cases = [
    { claims: { ...claims, iss: 'wrong' } }, { claims: { ...claims, aud: 'wrong' } },
    { claims: { ...claims, sid: 'not-a-uuid' } }, { claims: { ...claims, exp: claims.iat - 1 } },
    // Valid lifetime and recent issuance isolate expiration from the maximum-age check.
    { claims: { ...claims, iat: claims.iat - 120, exp: claims.iat - 60 } },
    { claims: { ...claims, iat: claims.iat + 60, exp: claims.iat + 660 } },
    { claims: { ...claims, jti: undefined } }, { claims: { ...claims, exp: claims.iat + 3600 } },
    { header: { ...header, kid: 'unknown' } }, { header: { ...header, typ: 'JWT' } },
    { header: { ...header, jku: 'https://untrusted.example/key' } }
  ];
  for (const value of cases) {
    const token = await new SignJWT(value.claims || claims).setProtectedHeader(value.header || header).sign(authSettings.privateKey);
    await assert.rejects(codec.verify(token));
  }
  const parts = result.access_token.split('.');
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
  await assert.rejects(codec.verify(parts.join('.')));
  const hs = await new SignJWT(claims).setProtectedHeader({ ...header, alg: 'HS256' }).sign(new Uint8Array(32));
  await assert.rejects(codec.verify(hs));
});

test('session configuration requires fixed verified keys and exact trusted origins', () => {
  assert.throws(() => sessionSettings({ ...authEnv, AUTH_ALLOWED_ORIGINS: '*' }, 'test'));
  assert.throws(() => sessionSettings({ ...authEnv, AUTH_ALLOWED_ORIGINS: 'http://evil.example' }, 'test'));
  assert.throws(() => sessionSettings({ ...authEnv, AUTH_PRIVATE_KEY: 'invalid' }, 'test'));
  assert.throws(() => sessionSettings({ ...authEnv, AUTH_ALLOWED_ORIGINS: 'http://localhost:5173' }, 'production'));
  const production = sessionSettings({ ...authEnv, AUTH_ALLOWED_ORIGINS: 'https://example.com' }, 'production');
  assert.equal(production.secureCookie, true);
  assert.equal(production.cookieName, '__Host-ecards_refresh');
});

test('browser auth rejects CSRF and hostile origins; preflight is narrowly allowlisted', async t => {
  const app = buildApp({ config: { ...loadConfig({ APP_ENV: 'test' }), auth: authSettings }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) }, database: { close: async () => {} } });
  t.after(() => app.close());
  const payload = { email: 'user@example.com', password: 'correct horse battery staple' };
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload,
    headers: { origin: 'https://evil.example', 'x-csrf-protection': '1' } })).statusCode, 403);
  const headers = { origin: 'http://localhost:5173', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-csrf-protection' };
  const allowed = await app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login', headers });
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers['access-control-allow-origin'], headers.origin);
  assert.equal(allowed.headers['access-control-allow-credentials'], 'true');
  assert.equal((await app.inject({ method: 'OPTIONS', url: '/api/v1/auth/login',
    headers: { ...headers, 'access-control-request-headers': 'untrusted-header' } })).statusCode, 403);
});

test('a valid JWT cannot bypass an unavailable session database', async t => {
  const app = buildApp({ config: { ...loadConfig({ APP_ENV: 'test' }), auth: authSettings }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) },
    database: { close: async () => {}, query: async () => { throw new Error('private database connection details'); } } });
  t.after(() => app.close());
  const signed = await jwtCodec(authSettings).sign(randomUUID(), randomUUID(), new Date(Date.now() + 86400000));
  const response = await app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${signed.access_token}` } });
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes('private'));
  assert.equal(response.headers['set-cookie'], undefined);
});
