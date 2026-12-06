import type { FastifyInstance } from 'fastify';
import type { healthController } from '../controllers/health.js';
export function registerHealthRoutes(app: FastifyInstance, controller: ReturnType<typeof healthController>) {
  app.get('/health', controller.health);
  app.get('/ready', controller.ready);
}
