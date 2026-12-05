import { enrollmentOptionsSchema, enrollmentVerificationSchema } from '../../validation/auth/enrollment.mjs';

export function registerEnrollmentRoutes(app, controller, guards) {
  const proof = [app.authorization.authenticated, guards.browserProof];
  app.post('/api/v1/auth/mfa/registration-options', { schema: enrollmentOptionsSchema, preHandler: proof }, controller.options);
  app.post('/api/v1/auth/mfa/registration-verifications', { schema: enrollmentVerificationSchema, preHandler: proof }, controller.verify);
}
