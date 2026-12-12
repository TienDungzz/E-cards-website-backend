import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings, Identity, EnrollmentInput, EnrollmentVerification } from '../../types/auth.js';
import type { beginEnrollment } from '../../services/auth/mfa/enrollment-options.js';
import type { finishEnrollment } from '../../services/auth/mfa/enrollment-verification.js';
import { requireIdentity } from '../../middlewares/authorization.js';

interface EnrollmentService {
  begin(identity: Identity, input: EnrollmentInput, origin: string | undefined): ReturnType<typeof beginEnrollment>;
  finish(identity: Identity, input: EnrollmentVerification, origin: string | undefined): ReturnType<typeof finishEnrollment>;
}
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function enrollmentController(service: EnrollmentService, settings: AuthSettings) {
  return {
    async options(request: FastifyRequest<{ Body: EnrollmentInput }>) {
      requireIdentity(request.identity);
      return { data: await service.begin(request.identity, request.body, request.headers.origin) };
    },
    async verify(request: FastifyRequest<{ Body: EnrollmentVerification }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      const data = await service.finish(request.identity, request.body, request.headers.origin);
      setRefreshCookie(reply, settings, '', new Date());
      return reply.code(201).send({ data });
    }
  };
}
