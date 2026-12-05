import { registerHealthRoutes } from './health.mjs';
import { registerCatalogRoutes } from './catalog.mjs';

export function registerRoutes(app, controllers) {
  registerHealthRoutes(app, controllers.health);
  registerCatalogRoutes(app, controllers.catalog);
}
