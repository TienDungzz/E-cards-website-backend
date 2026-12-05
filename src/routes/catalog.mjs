import { catalogListSchema } from '../validation/catalog.mjs';

export function registerCatalogRoutes(app, controller) {
  const options = { schema: catalogListSchema, preHandler: app.authorization.optional };
  app.get('/api/v1/occasions', options, controller.occasions);
  app.get('/api/v1/card-styles', options, controller.styles);
}
