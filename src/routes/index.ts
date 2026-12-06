import type { FastifyInstance } from 'fastify';
import type { createControllers } from '../controllers/index.js';
import { registerHealthRoutes } from './health.js';
import { registerCatalogRoutes } from './catalog.js';

export function registerRoutes(app: FastifyInstance, controllers: ReturnType<typeof createControllers>) {
  registerHealthRoutes(app, controllers.health);
  registerCatalogRoutes(app, controllers.catalog);
}
