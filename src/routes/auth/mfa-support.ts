import type { FastifyInstance } from 'fastify';
import type { supportController } from '../../controllers/auth/mfa-support.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import type { ResetInput, ResetVerification } from '../../types/mfa-setup.js';
import { supportOptionsSchema, supportVerificationSchema } from '../../validation/auth/mfa-setup.js';

export function registerSupportRoutes(app: FastifyInstance, controller: ReturnType<typeof supportController>, guards: ReturnType<typeof createAuthGuards>) {
  const proof = [app.authorization.capability('users.mfa.reset'), guards.browserProof];
  app.post<{ Params: { id: string }; Body: ResetInput }>('/api/v1/admin/users/:id/mfa-recovery-options', { schema: supportOptionsSchema, preHandler: proof }, controller.options);
  app.post<{ Params: { id: string }; Body: ResetVerification }>('/api/v1/admin/users/:id/mfa-recoveries', { schema: supportVerificationSchema, preHandler: proof }, controller.reset);
}
