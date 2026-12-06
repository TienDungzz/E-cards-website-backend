import type { FastifyRequest, FastifyReply } from 'fastify';
import type { RegistrationInput } from '../../types/auth.js';
import type { authService } from '../../services/auth/registration.js';
export function registrationController(service: ReturnType<typeof authService>) {
  return {
    async register(request: FastifyRequest<{ Body: RegistrationInput }>, reply: FastifyReply) {
      const result = await service.register(request.body);
      return reply.code(201).send({ data: result });
    },
    async verifyEmail(request: FastifyRequest<{ Body: { token: string } }>, reply: FastifyReply) {
      await service.verifyEmail(request.body.token);
      return reply.code(204).send();
    }
  };
}
