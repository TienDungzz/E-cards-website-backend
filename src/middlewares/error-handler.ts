import type { FastifyInstance, FastifyError } from 'fastify';
import { SessionError } from '../utils/auth/errors.js';

export function installErrorHandling(app: FastifyInstance) {
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found', request_id: request.id } });
  });
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof SessionError) {
      return reply.code(error.authStatus).send({ error: { code: error.authCode, message: 'Authentication rejected', request_id: request.id } });
    }
    if (error.code === 'AUTH_TOKEN_INVALID') {
      return reply.code(400).send({ error: { code: 'AUTH_TOKEN_INVALID', message: 'Invalid or expired token', request_id: request.id } });
    }
    if (error.code === 'DEPENDENCY_UNAVAILABLE') {
      return reply.code(503).send({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Dependency unavailable', request_id: request.id } });
    }
    const statusCode = error.statusCode ?? 500;
    const status = statusCode >= 400 && statusCode < 500 ? statusCode : 500;
    const code = status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 415 ? 'UNSUPPORTED_MEDIA_TYPE' : status < 500 ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR';
    if (status >= 500) request.log.error({ request_id: request.id, code }, 'Request failed');
    reply.code(status).send({ error: { code, message: status >= 500 ? 'Internal server error' : 'Request rejected', request_id: request.id } });
  });
}
