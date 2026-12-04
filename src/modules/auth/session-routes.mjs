import { sessionRepository } from './session-repository.mjs';
import { sessionService } from './session-service.mjs';
import { requireBrowserProof, setRefreshCookie } from './session-http.mjs';
import { loginSchema } from './session-schemas.mjs';
import { registerRefreshRoutes } from './refresh-routes.mjs';

export function registerSessionRoutes(app, database, config) {
  const settings = config.auth;
  const service = sessionService(sessionRepository(database), settings);
  const available = async () => {
    if (!settings.enabled || !database) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  const browser = async request => { await available(); requireBrowserProof(request, settings); };
  const bearer = async request => { await available(); request.identity = await service.authenticate(request.headers.authorization); };
  const sendTokens = (reply, result) => {
    setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
    return reply.send({ data: result.data });
  };
  app.decorateRequest('identity', null);
  app.post('/api/v1/auth/login', { schema: loginSchema, preHandler: browser }, async (request, reply) => sendTokens(reply, await service.login(request.body)));
  app.get('/api/v1/auth/me', { preHandler: bearer }, async request => ({ data: request.identity.user }));
  registerRefreshRoutes(app, database, config, service);
}
