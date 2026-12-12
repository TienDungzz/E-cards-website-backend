export const catalogListSchema = {
  querystring: { type: 'object', properties: {}, additionalProperties: false },
  response: {
    200: {
      type: 'object', required: ['data'], additionalProperties: false,
      properties: { data: { type: 'array', items: {
        type: 'object', required: ['id', 'code', 'label_vi', 'label_en'], additionalProperties: false,
        properties: { id: { type: 'integer' }, code: { type: 'string' }, label_vi: { type: 'string' }, label_en: { type: 'string' } }
      } } }
    }
  }
};

const template = {
  type: 'object', additionalProperties: false, required: ['id', 'code', 'name', 'occasion_id', 'style_id'],
  properties: {
    id: { type: 'string' }, code: { type: 'string' }, name: { type: 'string' },
    occasion_id: { type: ['integer', 'null'] }, style_id: { type: ['integer', 'null'] }
  }
};
export const templateListSchema = {
  querystring: { type: 'object', additionalProperties: false, properties: {
    limit: { type: 'string', pattern: '^([1-9]|[1-9][0-9]|100)$' },
    cursor: { type: 'string', pattern: '^[A-Za-z0-9_-]{82}$' }
  } },
  response: { 200: { type: 'object', required: ['data', 'meta'], properties: {
    data: { type: 'array', items: template },
    meta: { type: 'object', required: ['next_cursor'], properties: { next_cursor: { type: ['string', 'null'] } } }
  } } }
};
export const templateDetailSchema = {
  querystring: catalogListSchema.querystring,
  params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } },
  response: { 200: { type: 'object', required: ['data'], properties: { data: template } } }
};
