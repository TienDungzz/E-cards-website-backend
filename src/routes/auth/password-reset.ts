import type { FastifyInstance } from 'fastify';
import type { passwordResetController } from '../../controllers/auth/password-reset.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { requestSchema, resetSchema } from '../../validation/auth/password-reset.js';

export function registerPasswordResetRoutes(app: FastifyInstance, controller: ReturnType<typeof passwordResetController>, guards: ReturnType<typeof createAuthGuards>) {
  app.post<{ Body: { email: string } }>('/api/v1/auth/password-reset-requests', { schema: requestSchema, preHandler: guards.database }, controller.request);
  app.post<{ Body: { token: string; password: string } }>('/api/v1/auth/password-resets', { schema: resetSchema, preHandler: guards.database }, controller.reset);
}
