import { catalogService } from '../services/catalog.mjs';
import { catalogRepository } from '../repositories/catalog.mjs';
import { catalogController } from './catalog.mjs';
import { healthController } from './health.mjs';

export function createControllers(database, redis) {
  return {
    catalog: catalogController(catalogService(catalogRepository(database))),
    health: healthController(database, redis)
  };
}
