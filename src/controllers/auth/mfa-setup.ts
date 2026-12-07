import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings } from '../../types/auth.js';
import type { SetupCapability, SetupOptionsInput, SetupVerification } from '../../types/mfa-setup.js';
import type { setupService } from '../../services/auth/mfa/setup.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function setupController(service: ReturnType<typeof setupService>, settings: AuthSettings) {
  return {
    async status(request: FastifyRequest<{ Body: SetupCapability }>) {
      return { data: await service.status(request.body, request.headers.origin) };
    },
    async options(request: FastifyRequest<{ Body: SetupOptionsInput }>) {
      return { data: await service.options(request.body, request.headers.origin) };
    },
    async verify(request: FastifyRequest<{ Body: SetupVerification }>, reply: FastifyReply) {
      const data = await service.verify(request.body, request.headers.origin);
      setRefreshCookie(reply, settings);
      return reply.code(201).send({ data });
    }
  };
}
