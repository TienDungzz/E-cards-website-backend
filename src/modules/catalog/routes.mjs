import { catalogRepository } from './repository.mjs';
import { catalogService } from './service.mjs';
import { catalogListSchema } from './schemas.mjs';

export function registerCatalogRoutes(app, database) {
  const service = catalogService(catalogRepository(database));
  const options = { schema: catalogListSchema, preHandler: app.authorization.optional };
  app.get('/api/v1/occasions', options, async () => ({ data: await service.list('occasions') }));
  app.get('/api/v1/card-styles', options, async () => ({ data: await service.list('styles') }));
}
