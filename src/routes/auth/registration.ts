import type { RegistrationInput } from '../../types/auth.js';
import type { FastifyInstance } from 'fastify';
import type { registrationController } from '../../controllers/auth/registration.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { registrationSchema, verificationSchema } from '../../validation/auth/registration.js';

export function registerRegistrationRoutes(app: FastifyInstance, controller: ReturnType<typeof registrationController>, guards: ReturnType<typeof createAuthGuards>) {
  app.post<{ Body: RegistrationInput }>('/api/v1/auth/register', { schema: registrationSchema, preHandler: guards.database }, controller.register);
  app.post<{ Body: { token: string } }>('/api/v1/auth/verify-email', { schema: verificationSchema, preHandler: guards.database }, controller.verifyEmail);
}
