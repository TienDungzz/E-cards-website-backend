const feature = {
  type: 'object', additionalProperties: false, required: ['code', 'value_type', 'enabled', 'limit_value'],
  properties: {
    code: { type: 'string' },
    value_type: { type: 'string', enum: ['boolean', 'integer'] },
    enabled: { type: 'boolean' },
    limit_value: { type: ['string', 'null'], pattern: '^(0|[1-9][0-9]{0,18})$' }
  }
};

const template = {
  type: 'object', additionalProperties: false, required: ['id', 'code', 'name', 'occasion_id', 'style_id'],
  properties: {
    id: { type: 'string' }, code: { type: 'string' }, name: { type: 'string' },
    occasion_id: { type: ['integer', 'null'] }, style_id: { type: ['integer', 'null'] }
  }
};

const plan = {
  type: 'object', additionalProperties: false,
  required: ['id', 'code', 'name', 'version_id', 'version', 'features', 'templates'],
  properties: {
    id: { type: 'string' }, code: { type: 'string' }, name: { type: 'string' },
    version_id: { type: 'string' }, version: { type: 'integer', minimum: 1 },
    features: { type: 'array', items: feature },
    templates: { type: 'array', items: template }
  }
};

export const planListSchema = {
  querystring: { type: 'object', properties: {}, additionalProperties: false },
  response: {
    200: {
      type: 'object', required: ['data'], additionalProperties: false,
      properties: { data: { type: 'array', items: plan } }
    }
  }
};
