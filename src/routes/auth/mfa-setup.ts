import type { FastifyInstance } from 'fastify';
import type { setupController } from '../../controllers/auth/mfa-setup.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import type { SetupCapability, SetupOptionsInput, SetupVerification } from '../../types/mfa-setup.js';
import { setupStatusSchema, setupOptionsSchema, setupVerificationSchema } from '../../validation/auth/mfa-setup.js';

export function registerSetupRoutes(app: FastifyInstance, controller: ReturnType<typeof setupController>, guards: ReturnType<typeof createAuthGuards>) {
  app.post<{ Body: SetupCapability }>('/api/v1/auth/mfa/setup/status', { schema: setupStatusSchema, preHandler: guards.browser }, controller.status);
  app.post<{ Body: SetupOptionsInput }>('/api/v1/auth/mfa/setup/registration-options', { schema: setupOptionsSchema, preHandler: guards.browser }, controller.options);
  app.post<{ Body: SetupVerification }>('/api/v1/auth/mfa/setup/registration-verifications', { schema: setupVerificationSchema, preHandler: guards.browser }, controller.verify);
}
