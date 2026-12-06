export const requestSchema = { body: { type: 'object', required: ['email'], additionalProperties: false,
  properties: { email: { type: 'string', format: 'email', maxLength: 254 } } } };
export const resetSchema = { body: { type: 'object', required: ['token', 'password'], additionalProperties: false, properties: {
  token: { type: 'string', pattern: '^[a-zA-Z0-9_-]{43}$' }, password: { type: 'string', minLength: 15, maxLength: 128 }
} } };
