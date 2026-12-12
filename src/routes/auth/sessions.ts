import type { LoginInput } from '../../types/auth.js';
import type { FastifyInstance } from 'fastify';
import type { sessionController } from '../../controllers/auth/sessions.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { loginSchema } from '../../validation/auth/sessions.js';

export function registerSessionRoutes(app: FastifyInstance, controller: ReturnType<typeof sessionController>, guards: ReturnType<typeof createAuthGuards>) {
  app.post<{ Body: LoginInput }>('/api/v1/auth/login', { schema: loginSchema, preHandler: guards.browser }, controller.login);
  app.get('/api/v1/auth/me', { preHandler: app.authorization.authenticated }, controller.me);
}
