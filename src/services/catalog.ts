import type { CatalogRepository, CatalogService, CatalogKind } from '../types.js';
import { SessionError } from '../utils/auth/errors.js';

function decodeCursor(token: string) {
  const decoded = Buffer.from(token, 'base64url').toString('utf8');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(decoded);
  if (!match?.[1] || !match[2] || Buffer.from(decoded).toString('base64url') !== token) throw new SessionError('INVALID_CURSOR', 400);
  const createdAt = match[1];
  const date = new Date(createdAt);
  if (createdAt.startsWith('0000') || !Number.isFinite(date.getTime()) || date.toISOString() !== createdAt) {
    throw new SessionError('INVALID_CURSOR', 400);
  }
  return { createdAt, id: match[2] };
}
export function catalogService(repository: CatalogRepository): CatalogService {
  return {
    async list(kind: CatalogKind) {
      const rows = await repository.list(kind);
      return rows.map(({ id, code, label_vi, label_en }) => ({ id, code, label_vi, label_en }));
    },
    findTemplate(id) { return repository.findTemplate(id); },
    async listTemplates(limit, cursor) {
      const rows = await repository.listTemplates(limit + 1, cursor ? decodeCursor(cursor) : undefined);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      const next = rows.length > limit && last ? Buffer.from(`${last.created_at.toISOString()}|${last.id}`).toString('base64url') : null;
      return { data: page.map(({ id, code, name, occasion_id, style_id }) => ({ id, code, name, occasion_id, style_id })),
        meta: { next_cursor: next } };
    }
  };
}
