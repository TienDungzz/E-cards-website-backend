import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings } from '../types/auth.js';
import { SessionError } from '../utils/auth/errors.js';

export function installAuthCors(app: FastifyInstance, settings: AuthSettings) {
  if (!settings.enabled) return;
  const allowedHeaders = ['authorization', 'content-type', 'x-csrf-protection', 'x-request-id', 'x-reauth-token'];
  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin !== undefined && !settings.origins.includes(origin)) throw new SessionError('ORIGIN_REJECTED', 403);
    if (origin) {
      reply.header('Vary', 'Origin');
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Access-Control-Allow-Credentials', 'true');
    }
    if (request.method !== 'OPTIONS') return;
    const requested = String(request.headers['access-control-request-headers'] || '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean);
    if (!origin || !['GET', 'POST', 'DELETE'].includes(String(request.headers['access-control-request-method'] || '')) || requested.length > 16 ||
      requested.some(header => !allowedHeaders.includes(header))) throw new SessionError('ORIGIN_REJECTED', 403);
    reply.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    reply.header('Access-Control-Allow-Headers', allowedHeaders.join(', '));
    return reply.code(204).send();
  });
  app.options('/*', async (request, reply) => reply.code(204).send());
}

export function requireBrowserProof(request: FastifyRequest, settings: AuthSettings) {
  if (!settings.enabled || !settings.origins.includes(request.headers.origin || '') || request.headers['x-csrf-protection'] !== '1' ||
    (String(request.headers['content-type'] || '').split(';')[0] || '').trim().toLowerCase() !== 'application/json') {
    throw new SessionError('CSRF_REJECTED', 403);
  }
}

export function refreshCookie(request: FastifyRequest, settings: AuthSettings) {
  if (!settings.enabled) return undefined;
  const header = request.headers.cookie || '';
  if (header.length > 4096) return undefined;
  const values = header.split(';').map(value => value.trim()).filter(value => value.startsWith(`${settings.cookieName}=`));
  if (values.length !== 1) return undefined;
  const token = (values[0] || '').slice(settings.cookieName.length + 1);
  return /^[a-zA-Z0-9_-]{43}$/.test(token) ? token : undefined;
}

export function setRefreshCookie(reply: FastifyReply, settings: AuthSettings, token = '', expiresAt = new Date()) {
  if (!settings.enabled) return;
  const age = token ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)) : 0;
  reply.header('Set-Cookie', `${settings.cookieName}=${token || ''}; Max-Age=${age}; Path=/; HttpOnly; SameSite=Lax${settings.secureCookie ? '; Secure' : ''}`);
}
