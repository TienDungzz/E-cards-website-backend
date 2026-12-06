import type { Database, RedisPort } from '../types.js';
import { catalogService } from '../services/catalog.js';
import { catalogRepository } from '../repositories/catalog.js';
import { catalogController } from './catalog.js';
import { healthController } from './health.js';

export function createControllers(database: Database | undefined, redis: RedisPort | undefined) {
  return {
    catalog: catalogController(catalogService(catalogRepository(database))),
    health: healthController(database, redis)
  };
}
