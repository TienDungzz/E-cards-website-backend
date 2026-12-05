import { registrationSchema, verificationSchema } from '../../validation/auth/registration.mjs';

export function registerRegistrationRoutes(app, controller, guards) {
  app.post('/api/v1/auth/register', { schema: registrationSchema, preHandler: guards.database }, controller.register);
  app.post('/api/v1/auth/verify-email', { schema: verificationSchema, preHandler: guards.database }, controller.verifyEmail);
}
