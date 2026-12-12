import type { MfaVerification } from '../../types/auth.js';
import type { FastifyInstance } from 'fastify';
import type { mfaController } from '../../controllers/auth/mfa.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { mfaLoginSchema } from '../../validation/auth/mfa.js';

export function registerMfaLoginRoutes(app: FastifyInstance, controller: ReturnType<typeof mfaController>, guards: ReturnType<typeof createAuthGuards>) {
  app.post<{ Body: MfaVerification }>('/api/v1/auth/mfa/login-verifications', { schema: mfaLoginSchema, preHandler: guards.browser }, controller.verify);
}
