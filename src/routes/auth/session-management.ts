import type { FastifyInstance } from 'fastify';
import type { sessionManagementController } from '../../controllers/auth/session-management.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import type { SessionListQuery } from '../../types/session-management.js';
import { sessionListSchema, sessionRevokeSchema } from '../../validation/auth/session-management.js';

export function registerSessionManagementRoutes(app: FastifyInstance, controller: ReturnType<typeof sessionManagementController>, guards: ReturnType<typeof createAuthGuards>) {
  app.get<{ Querystring: SessionListQuery }>('/api/v1/me/sessions', { schema: sessionListSchema, preHandler: app.authorization.authenticated }, controller.list);
  app.delete<{ Params: { id: string } }>('/api/v1/me/sessions/:id', { schema: sessionRevokeSchema,
    preHandler: [app.authorization.authenticated, guards.browserProof] }, controller.revoke);
}
