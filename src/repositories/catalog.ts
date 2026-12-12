import type { Database, CatalogKind, CatalogRow, CatalogRepository, SqlRow, TemplateMetadata, TemplateRow } from '../types.js';
const queries = Object.freeze({
  occasions: 'SELECT id, code, label_vi, label_en FROM public.occasions WHERE is_active=true ORDER BY id',
  styles: 'SELECT id, code, label_vi, label_en FROM public.card_styles WHERE is_active=true ORDER BY id'
});

export function catalogRepository(database: Database | undefined): CatalogRepository {
  async function read<Row extends SqlRow>(sql: string, values: unknown[] = []) {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    try { return (await database.query<Row>(sql, values)).rows; } catch {
      throw Object.assign(new Error('Catalog unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    }
  }
  const columns = 'id, code, name, occasion_id, style_id';
  return {
    async list(kind: CatalogKind) {
      if (!Object.hasOwn(queries, kind)) throw new Error('Unknown catalog.');
      return read<CatalogRow>(queries[kind]);
    },
    listTemplates(limit, cursor) {
      const boundary = cursor ? 'AND (created_at, id) < ($2::timestamptz, $3::uuid)' : '';
      return read<TemplateRow>(`SELECT ${columns}, created_at FROM public.card_templates WHERE is_active
        ${boundary} ORDER BY created_at DESC, id DESC LIMIT $1`, cursor ? [limit, cursor.createdAt, cursor.id] : [limit]);
    },
    async findTemplate(id) {
      const rows = await read<TemplateMetadata>(`SELECT ${columns} FROM public.card_templates WHERE is_active AND id=$1`, [id]);
      return rows[0];
    }
  };
}
