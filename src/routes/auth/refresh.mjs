import { emptySessionBody } from '../../validation/auth/sessions.mjs';

export function registerRefreshRoutes(app, controller, guards) {
  const browser = { schema: emptySessionBody, preHandler: guards.browser };
  app.post('/api/v1/auth/refresh', browser, controller.refresh);
  app.post('/api/v1/auth/logout', browser, controller.logout);
  app.post('/api/v1/auth/logout-all', { schema: emptySessionBody, preHandler: app.authorization.authenticated }, controller.logoutAll);
}
