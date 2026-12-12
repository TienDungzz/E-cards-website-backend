export const sessionListSchema = { querystring: { type: 'object', additionalProperties: false, properties: {
  limit: { type: 'string', pattern: '^([1-9]|[1-9][0-9]|100)$' }, cursor: { type: 'string', pattern: '^[A-Za-z0-9_-]{48}$' }
} } };
export const sessionRevokeSchema = { params: { type: 'object', additionalProperties: false, required: ['id'], properties: {
  id: { type: 'string', format: 'uuid' }
} }, body: { type: 'object', additionalProperties: false } };
