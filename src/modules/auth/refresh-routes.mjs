import { refreshRepository } from './refresh-repository.mjs';
import { refreshService } from './refresh-service.mjs';
import { SessionError } from './session-errors.mjs';
import { requireBrowserProof, refreshCookie, setRefreshCookie } from './session-http.mjs';
import { emptySessionBody } from './session-schemas.mjs';

export function registerRefreshRoutes(app, database, config, sessions) {
  const settings = config.auth;
  const service = refreshService(refreshRepository(database), settings);
  const available = async () => {
    if (!settings.enabled || !database) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  const browser = async request => { await available(); requireBrowserProof(request, settings); };
  const bearer = async request => { await available(); request.identity = await sessions.authenticate(request.headers.authorization); };
  app.post('/api/v1/auth/refresh', { schema: emptySessionBody, preHandler: browser }, async (request, reply) => {
    try {
      const result = await service.refresh(refreshCookie(request, settings));
      setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
      return reply.send({ data: result.data });
    } catch (error) {
      if (error instanceof SessionError && error.authStatus === 401) setRefreshCookie(reply, settings);
      throw error;
    }
  });
  app.post('/api/v1/auth/logout', { schema: emptySessionBody, preHandler: browser }, async (request, reply) => {
    await service.logout(refreshCookie(request, settings));
    setRefreshCookie(reply, settings);
    return reply.code(204).send();
  });
  app.post('/api/v1/auth/logout-all', { schema: emptySessionBody, preHandler: bearer }, async (request, reply) => {
    await service.logoutAll(request.identity);
    setRefreshCookie(reply, settings);
    return reply.code(204).send();
  });
}
