import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings } from '../../types/auth.js';
import type { SessionListQuery } from '../../types/session-management.js';
import type { sessionManagementService } from '../../services/auth/session-management.js';
import { requireIdentity } from '../../middlewares/authorization.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function sessionManagementController(service: ReturnType<typeof sessionManagementService>, auth: AuthSettings) {
  return {
    async list(request: FastifyRequest<{ Querystring: SessionListQuery }>) {
      requireIdentity(request.identity);
      return service.list(request.identity, request.query);
    },
    async revoke(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      const sid = request.params.id.toLowerCase();
      await service.revoke(request.identity, sid);
      if (sid === request.identity.sid) setRefreshCookie(reply, auth);
      return reply.code(204).send();
    }
  };
}
