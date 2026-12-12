import type { FastifyRequest, FastifyReply } from 'fastify';
import type { ResetInput, ResetVerification } from '../../types/mfa-setup.js';
import type { supportService } from '../../services/auth/mfa/support.js';
import { requireIdentity } from '../../middlewares/authorization.js';

export function supportController(service: ReturnType<typeof supportService>) {
  return {
    async options(request: FastifyRequest<{ Params: { id: string }; Body: ResetInput }>) {
      requireIdentity(request.identity);
      return { data: await service.options(request.identity, request.params.id, request.body, request.headers.origin) };
    },
    async reset(request: FastifyRequest<{ Params: { id: string }; Body: ResetVerification }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      return reply.code(201).send({ data: await service.reset(request.identity, request.params.id, request.body, request.headers.origin) });
    }
  };
}
