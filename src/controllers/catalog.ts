import type { CatalogService } from '../types.js';
export function catalogController(service: CatalogService) {
  return {
    async occasions() { return { data: await service.list('occasions') }; },
    async styles() { return { data: await service.list('styles') }; }
  };
}
