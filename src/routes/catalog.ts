import type { FastifyInstance } from 'fastify';
import type { catalogController } from '../controllers/catalog.js';
import { catalogListSchema, templateListSchema, templateDetailSchema } from '../validation/catalog.js';

export function registerCatalogRoutes(app: FastifyInstance, controller: ReturnType<typeof catalogController>) {
  const options = { schema: catalogListSchema, preHandler: app.authorization.optional };
  app.get('/api/v1/occasions', options, controller.occasions);
  app.get('/api/v1/card-styles', options, controller.styles);
  app.get<{ Querystring: { limit?: string; cursor?: string } }>('/api/v1/card-templates', { ...options, schema: templateListSchema }, controller.templates);
  app.get<{ Params: { id: string } }>('/api/v1/card-templates/:id', { ...options, schema: templateDetailSchema }, controller.template);
}
