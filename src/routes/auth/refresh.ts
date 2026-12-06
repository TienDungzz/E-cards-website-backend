import type { FastifyInstance } from 'fastify';
import type { refreshController } from '../../controllers/auth/refresh.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { emptySessionBody } from '../../validation/auth/sessions.js';

export function registerRefreshRoutes(app: FastifyInstance, controller: ReturnType<typeof refreshController>, guards: ReturnType<typeof createAuthGuards>) {
  const browser = { schema: emptySessionBody, preHandler: guards.browser };
  app.post('/api/v1/auth/refresh', browser, controller.refresh);
  app.post('/api/v1/auth/logout', browser, controller.logout);
  app.post('/api/v1/auth/logout-all', { schema: emptySessionBody, preHandler: app.authorization.authenticated }, controller.logoutAll);
}
