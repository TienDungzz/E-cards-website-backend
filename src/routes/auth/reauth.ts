import type { FastifyInstance } from 'fastify';
import type { reauthController } from '../../controllers/auth/reauth.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import type { ReauthIntent, ReauthVerification } from '../../types/reauth.js';
import { reauthOptionsSchema, reauthVerificationSchema } from '../../validation/auth/reauth.js';

export function registerReauthRoutes(app: FastifyInstance, controller: ReturnType<typeof reauthController>, guards: ReturnType<typeof createAuthGuards>) {
  const proof = [app.authorization.authenticated, guards.browserProof];
  app.post<{ Body: ReauthIntent }>('/api/v1/auth/reauth/options', { schema: reauthOptionsSchema, preHandler: proof }, controller.options);
  app.post<{ Body: ReauthVerification }>('/api/v1/auth/reauth/verifications', { schema: reauthVerificationSchema, preHandler: proof }, controller.verify);
}
