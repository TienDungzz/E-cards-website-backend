import type { FastifyInstance } from 'fastify';
import type { plansController } from '../controllers/plans.js';
import { planListSchema } from '../validation/plans.js';

export function registerPlanRoutes(app: FastifyInstance, controller: ReturnType<typeof plansController>) {
  app.get('/api/v1/plans', { schema: planListSchema, preHandler: app.authorization.optional }, controller.list);
}
