import type { CatalogRepository, CatalogService, CatalogKind } from '../types.js';
export function catalogService(repository: CatalogRepository): CatalogService {
  return {
    async list(kind: CatalogKind) {
      const rows = await repository.list(kind);
      return rows.map(({ id, code, label_vi, label_en }) => ({ id, code, label_vi, label_en }));
    }
  };
}
