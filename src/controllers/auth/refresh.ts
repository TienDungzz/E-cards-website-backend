import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings } from '../../types/auth.js';
import type { refreshService } from '../../services/auth/refresh.js';
import { requireIdentity } from '../../middlewares/authorization.js';
import { SessionError } from '../../utils/auth/errors.js';
import { refreshCookie, setRefreshCookie } from '../../middlewares/auth-http.js';

export function refreshController(service: ReturnType<typeof refreshService>, settings: AuthSettings) {
  return {
    async refresh(request: FastifyRequest, reply: FastifyReply) {
      try {
        const result = await service.refresh(refreshCookie(request, settings));
        setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
        return reply.send({ data: result.data });
      } catch (error) {
        if (error instanceof SessionError && error.authStatus === 401) setRefreshCookie(reply, settings);
        throw error;
      }
    },
    async logout(request: FastifyRequest, reply: FastifyReply) {
      await service.logout(refreshCookie(request, settings));
      setRefreshCookie(reply, settings);
      return reply.code(204).send();
    },
    async logoutAll(request: FastifyRequest, reply: FastifyReply) {
      requireIdentity(request.identity);
      await service.logoutAll(request.identity);
      setRefreshCookie(reply, settings);
      return reply.code(204).send();
    }
  };
}
