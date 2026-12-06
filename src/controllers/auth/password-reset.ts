import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings } from '../../types/auth.js';
import type { passwordResetService } from '../../services/auth/password-reset.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function passwordResetController(service: ReturnType<typeof passwordResetService>, settings: AuthSettings) {
  return {
    async request(request: FastifyRequest<{ Body: { email: string } }>, reply: FastifyReply) {
      await service.request(request.body.email);
      return reply.code(202).send({ data: { status: 'request_received' } });
    },
    async reset(request: FastifyRequest<{ Body: { token: string; password: string } }>, reply: FastifyReply) {
      await service.reset(request.body.token, request.body.password);
      if (settings.enabled) setRefreshCookie(reply, settings);
      return reply.code(204).send();
    }
  };
}
