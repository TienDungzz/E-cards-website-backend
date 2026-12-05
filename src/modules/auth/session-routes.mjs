import { sessionRepository } from './session-repository.mjs';
import { sessionService } from './session-service.mjs';
import { requireBrowserProof, setRefreshCookie } from './session-http.mjs';
import { loginSchema } from './session-schemas.mjs';
import { registerRefreshRoutes } from './refresh-routes.mjs';
import { beginMfa, finishMfa } from './mfa-login.mjs';
import { mfaLoginSchema } from './mfa-schemas.mjs';
import { registerEnrollmentRoutes } from './enrollment-routes.mjs';

export function registerSessionRoutes(app, database, config) {
  const settings = config.auth;
  const service = sessionService(sessionRepository(database), settings, (user, origin) => beginMfa(database, settings, user, origin));
  const available = async () => {
    if (!settings.enabled || !database) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  const browser = async request => { await available(); requireBrowserProof(request, settings); };
  const bearer = app.authorization.authenticated;
  const sendTokens = (reply, result) => {
    if (result.pending) return reply.code(202).send({ data: result.pending });
    setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
    return reply.send({ data: result.data });
  };
  app.post('/api/v1/auth/login', { schema: loginSchema, preHandler: browser }, async (request, reply) => sendTokens(reply, await service.login(request.body, request.headers.origin)));
  app.post('/api/v1/auth/mfa/login-verifications', { schema: mfaLoginSchema, preHandler: browser }, async (request, reply) => {
    return sendTokens(reply, await finishMfa(database, settings, request.body, request.headers.origin));
  });
  app.get('/api/v1/auth/me', { preHandler: bearer }, async request => ({ data: request.identity.user }));
  registerRefreshRoutes(app, database, config);
  registerEnrollmentRoutes(app, database, config);
}
