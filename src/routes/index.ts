import type { FastifyInstance } from 'fastify';
import type { createControllers } from '../controllers/index.js';
import type { createAuthGuards } from '../middlewares/auth-guards.js';
import { registerHealthRoutes } from './health.js';
import { registerCatalogRoutes } from './catalog.js';
import { registerPlanRoutes } from './plans.js';
import { registerAuthRoutes } from './auth/index.js';

export function registerRoutes(app: FastifyInstance, controllers: ReturnType<typeof createControllers>, guards: ReturnType<typeof createAuthGuards>) {
  registerHealthRoutes(app, controllers.health);
  registerCatalogRoutes(app, controllers.catalog);
  registerPlanRoutes(app, controllers.plans);
  registerAuthRoutes(app, controllers, guards);
}
