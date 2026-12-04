import { SessionError } from '../modules/auth/session-errors.mjs';
import { uuidPattern } from '../modules/auth/jwt.mjs';
import { sessionService } from '../modules/auth/session-service.mjs';
import { sessionRepository } from '../modules/auth/session-repository.mjs';

const permissions = Object.freeze({
  'account.self': ['customer', 'staff', 'admin'],
  'cards.own': ['customer', 'staff', 'admin'],
  'media.own': ['customer', 'staff', 'admin'],
  'billing.own': ['customer', 'staff', 'admin'],
  'admin.access': ['staff', 'admin'],
  'support.read': ['staff', 'admin'],
  'users.manage': ['staff', 'admin'],
  'users.roles.admin': ['admin'],
  'pricing.manage': ['staff', 'admin'],
  'discounts.manage': ['staff', 'admin'],
  'analytics.read': ['staff', 'admin'],
  'templates.draft': ['staff', 'admin'],
  'templates.release': ['admin']
});

function requireIdentity(identity) {
  if (!identity || !uuidPattern.test(identity.sub || '') || !uuidPattern.test(identity.sid || '') ||
    identity.user?.id !== identity.sub || !['customer', 'staff', 'admin'].includes(identity.user?.role)) {
    throw new SessionError();
  }
}

// Identity and resource must come from trusted session/repository code, never request payloads.
export function assertCapability(identity, capability) {
  requireIdentity(identity);
  if (!Object.hasOwn(permissions, capability) || !permissions[capability].includes(identity.user.role)) {
    throw new SessionError('FORBIDDEN', 403);
  }
  if (['staff', 'admin'].includes(identity.user.role) && identity.assurance?.mfa !== true) {
    throw new SessionError('MFA_REQUIRED', 403);
  }
}

export function assertOwnership(identity, resource) {
  assertCapability(identity, 'account.self');
  if (!resource || resource.user_id !== identity.sub) throw new SessionError('NOT_FOUND', 404);
}

export function assertRoleAssignment(identity, target, nextRole) {
  assertCapability(identity, 'users.manage');
  if (!target || !['customer', 'staff', 'admin'].includes(nextRole)) throw new SessionError('FORBIDDEN', 403);
  if (target.role === 'admin' || nextRole === 'admin') assertCapability(identity, 'users.roles.admin');
}

export function installAuthorization(app, database, config) {
  const sessions = sessionService(sessionRepository(database), config.auth);
  const authenticated = async request => {
    if (!config.auth.enabled || !database) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    // Always reload; an injected or cached request.identity never grants access.
    request.identity = await sessions.authenticate(request.headers.authorization);
  };
  app.decorateRequest('identity', null);
  app.decorateRequest('ownedResource', null);
  app.decorate('authorization', Object.freeze({ authenticated,
    optional: async request => { if (request.headers.authorization !== undefined) await authenticated(request); },
    capability: capability => async request => { await authenticated(request); assertCapability(request.identity, capability); },
    owner: loader => async request => {
      await authenticated(request);
      const resource = await loader(request, request.identity.sub);
      assertOwnership(request.identity, resource);
      request.ownedResource = resource;
    }
  }));
}
