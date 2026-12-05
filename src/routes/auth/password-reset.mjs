import { requestSchema, resetSchema } from '../../validation/auth/password-reset.mjs';

export function registerPasswordResetRoutes(app, controller, guards) {
  app.post('/api/v1/auth/password-reset-requests', { schema: requestSchema, preHandler: guards.database }, controller.request);
  app.post('/api/v1/auth/password-resets', { schema: resetSchema, preHandler: guards.database }, controller.reset);
}
