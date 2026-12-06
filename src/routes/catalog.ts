import type { FastifyInstance } from 'fastify';
import type { catalogController } from '../controllers/catalog.js';
import { catalogListSchema } from '../validation/catalog.js';

export function registerCatalogRoutes(app: FastifyInstance, controller: ReturnType<typeof catalogController>) {
  const options = { schema: catalogListSchema, preHandler: app.authorization.optional };
  app.get('/api/v1/occasions', options, controller.occasions);
  app.get('/api/v1/card-styles', options, controller.styles);
}
