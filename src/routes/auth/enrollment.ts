import type { EnrollmentInput, EnrollmentVerification } from '../../types/auth.js';
import type { FastifyInstance } from 'fastify';
import type { enrollmentController } from '../../controllers/auth/enrollment.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { enrollmentOptionsSchema, enrollmentVerificationSchema } from '../../validation/auth/enrollment.js';

export function registerEnrollmentRoutes(app: FastifyInstance, controller: ReturnType<typeof enrollmentController>, guards: ReturnType<typeof createAuthGuards>) {
  const proof = [app.authorization.authenticated, guards.browserProof];
  app.post<{ Body: EnrollmentInput }>('/api/v1/auth/mfa/registration-options', { schema: enrollmentOptionsSchema, preHandler: proof }, controller.options);
  app.post<{ Body: EnrollmentVerification }>('/api/v1/auth/mfa/registration-verifications', { schema: enrollmentVerificationSchema, preHandler: proof }, controller.verify);
}
