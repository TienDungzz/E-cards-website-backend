export function catalogService(repository) {
  return {
    async list(kind) {
      const rows = await repository.list(kind);
      return rows.map(({ id, code, label_vi, label_en }) => ({ id, code, label_vi, label_en }));
    }
  };
}
