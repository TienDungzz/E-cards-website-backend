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
