import { registerHealthRoutes } from './health.mjs';
import { registerCatalogRoutes } from './catalog.mjs';
import { registerAuthRoutes } from './auth/index.mjs';

export function registerRoutes(app, controllers, guards) {
  registerHealthRoutes(app, controllers.health);
  registerCatalogRoutes(app, controllers.catalog);
  registerAuthRoutes(app, controllers, guards);
}
