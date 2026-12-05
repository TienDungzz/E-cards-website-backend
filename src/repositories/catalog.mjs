const queries = Object.freeze({
  occasions: 'SELECT id, code, label_vi, label_en FROM public.occasions WHERE is_active=true ORDER BY id',
  styles: 'SELECT id, code, label_vi, label_en FROM public.card_styles WHERE is_active=true ORDER BY id'
});

export function catalogRepository(database) {
  return {
    async list(kind) {
      if (!Object.hasOwn(queries, kind)) throw new Error('Unknown catalog.');
      if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      try { return (await database.query(queries[kind])).rows; } catch {
        throw Object.assign(new Error('Catalog unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      }
    }
  };
}
