import { mfaLoginSchema } from '../../validation/auth/mfa.mjs';

export function registerMfaLoginRoutes(app, controller, guards) {
  app.post('/api/v1/auth/mfa/login-verifications', { schema: mfaLoginSchema, preHandler: guards.browser }, controller.verify);
}
