import { catalogRepository } from './repository.mjs';
import { catalogService } from './service.mjs';
import { catalogListSchema } from './schemas.mjs';

export function registerCatalogRoutes(app, database) {
  const service = catalogService(catalogRepository(database));
  app.get('/api/v1/occasions', { schema: catalogListSchema }, async () => ({ data: await service.list('occasions') }));
  app.get('/api/v1/card-styles', { schema: catalogListSchema }, async () => ({ data: await service.list('styles') }));
}
