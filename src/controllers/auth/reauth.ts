import type { FastifyRequest } from 'fastify';
import type { ReauthIntent, ReauthVerification } from '../../types/reauth.js';
import type { reauthService } from '../../services/auth/reauth.js';
import { requireIdentity } from '../../middlewares/authorization.js';

export function reauthController(service: ReturnType<typeof reauthService>) {
  return {
    async options(request: FastifyRequest<{ Body: ReauthIntent }>) {
      requireIdentity(request.identity);
      return { data: await service.options(request.identity, request.body, request.headers.origin) };
    },
    async verify(request: FastifyRequest<{ Body: ReauthVerification }>) {
      requireIdentity(request.identity);
      return { data: await service.verify(request.identity, request.body, request.headers.origin) };
    }
  };
}
