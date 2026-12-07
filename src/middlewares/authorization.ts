import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database, AppConfig } from '../types.js';
import type { Identity, Role } from '../types/auth.js';
import type { Authorization, OwnedResource } from '../types/http.js';
import { SessionError } from '../utils/auth/errors.js';
import { uuidPattern } from '../utils/auth/jwt.js';
import { sessionService } from '../services/auth/sessions.js';
import { sessionRepository } from '../repositories/auth/sessions.js';

const permissions: Readonly<Record<string, readonly Role[]>> = Object.freeze({
  'account.self': ['customer', 'staff', 'admin'],
  'cards.own': ['customer', 'staff', 'admin'],
  'media.own': ['customer', 'staff', 'admin'],
  'billing.own': ['customer', 'staff', 'admin'],
  'admin.access': ['staff', 'admin'],
  'support.read': ['staff', 'admin'],
  'users.manage': ['staff', 'admin'],
  'users.mfa.reset': ['staff', 'admin'],
  'users.roles.admin': ['admin'],
  'pricing.manage': ['staff', 'admin'],
  'discounts.manage': ['staff', 'admin'],
  'analytics.read': ['staff', 'admin'],
  'templates.draft': ['staff', 'admin'],
  'templates.release': ['admin']
});

export function requireIdentity(identity: Identity | null | undefined): asserts identity is Identity {
  if (!identity || !uuidPattern.test(identity.sub || '') || !uuidPattern.test(identity.sid || '') ||
    identity.user?.id !== identity.sub || !['customer', 'staff', 'admin'].includes(identity.user?.role)) {
    throw new SessionError();
  }
}

// Identity and resource must come from trusted session/repository code, never request payloads.
export function assertCapability(identity: Identity | null | undefined, capability: string): asserts identity is Identity {
  requireIdentity(identity);
  if (!Object.hasOwn(permissions, capability) || !permissions[capability]?.includes(identity.user.role)) {
    throw new SessionError('FORBIDDEN', 403);
  }
  if (['staff', 'admin'].includes(identity.user.role) && identity.assurance?.mfa !== true) {
    throw new SessionError('MFA_REQUIRED', 403);
  }
}

export function assertOwnership(identity: Identity | null | undefined, resource: OwnedResource | undefined) {
  assertCapability(identity, 'account.self');
  if (!resource || resource.user_id !== identity.sub) throw new SessionError('NOT_FOUND', 404);
}

export function assertRoleAssignment(identity: Identity | null | undefined, target: { role: string } | undefined, nextRole: string) {
  assertCapability(identity, 'users.manage');
  if (!target || !['customer', 'staff', 'admin'].includes(nextRole)) throw new SessionError('FORBIDDEN', 403);
  if (target.role === 'admin' || nextRole === 'admin') assertCapability(identity, 'users.roles.admin');
}

export function installAuthorization(app: FastifyInstance, database: Database | undefined, config: AppConfig) {
  const sessions = sessionService(sessionRepository(database), config.auth);
  const authenticated = async (request: FastifyRequest) => {
    if (!config.auth.enabled || !database) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    // Always reload; an injected or cached request.identity never grants access.
    request.identity = await sessions.authenticate(request.headers.authorization);
  };
  app.decorateRequest('identity', null);
  app.decorateRequest('ownedResource', null);
  const authorization: Authorization = { authenticated,
    optional: async request => { if (request.headers.authorization !== undefined) await authenticated(request); },
    capability: capability => async request => { await authenticated(request); assertCapability(request.identity, capability); },
    owner: loader => async request => {
      await authenticated(request);
      requireIdentity(request.identity);
      const resource = await loader(request, request.identity.sub);
      assertOwnership(request.identity, resource);
      request.ownedResource = resource ?? null;
    }
  };
  app.decorate('authorization', Object.freeze(authorization));
}
