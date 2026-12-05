import { loginSchema } from '../../validation/auth/sessions.mjs';

export function registerSessionRoutes(app, controller, guards) {
  app.post('/api/v1/auth/login', { schema: loginSchema, preHandler: guards.browser }, controller.login);
  app.get('/api/v1/auth/me', { preHandler: app.authorization.authenticated }, controller.me);
}
