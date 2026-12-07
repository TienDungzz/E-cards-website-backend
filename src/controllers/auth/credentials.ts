import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AppConfig } from '../../types.js';
import type { EnrollmentVerification } from '../../types/auth.js';
import type { CredentialOptionsInput, PasswordChangeInput } from '../../types/reauth.js';
import type { credentialService } from '../../services/auth/credentials.js';
import { requireIdentity } from '../../middlewares/authorization.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

function grantHeader(request: FastifyRequest) {
  const value = request.headers['x-reauth-token'];
  return typeof value === 'string' ? value : undefined;
}

export function credentialController(service: ReturnType<typeof credentialService>, config: AppConfig) {
  return {
    async list(request: FastifyRequest) {
      requireIdentity(request.identity);
      return { data: await service.list(request.identity) };
    },
    async options(request: FastifyRequest<{ Body: CredentialOptionsInput }>) {
      requireIdentity(request.identity);
      return { data: await service.options(request.identity, request.body, grantHeader(request), request.headers.origin) };
    },
    async verify(request: FastifyRequest<{ Body: EnrollmentVerification }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      const data = await service.verify(request.identity, request.body, grantHeader(request), request.headers.origin);
      setRefreshCookie(reply, config.auth);
      return reply.code(201).send({ data });
    },
    async revoke(request: FastifyRequest<{ Params: { id: string }; Body: { version: string } }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      await service.revoke(request.identity, request.params.id, request.body.version, grantHeader(request), request.headers.origin);
      setRefreshCookie(reply, config.auth);
      return reply.code(204).send();
    },
    async password(request: FastifyRequest<{ Body: PasswordChangeInput }>, reply: FastifyReply) {
      requireIdentity(request.identity);
      await service.password(request.identity, request.body, grantHeader(request), request.headers.origin);
      setRefreshCookie(reply, config.auth);
      return reply.code(204).send();
    }
  };
}
