import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings, LoginInput } from '../../types/auth.js';
import type { sessionService } from '../../services/auth/sessions.js';
import { requireIdentity } from '../../middlewares/authorization.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function sessionController(service: ReturnType<typeof sessionService>, settings: AuthSettings) {
  return {
    async login(request: FastifyRequest<{ Body: LoginInput }>, reply: FastifyReply) {
      const result = await service.login(request.body, request.headers.origin);
      if ('pending' in result) return reply.code(202).send({ data: result.pending });
      setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
      return reply.send({ data: result.data });
    },
    async me(request: FastifyRequest) { requireIdentity(request.identity); return { data: request.identity.user }; }
  };
}
