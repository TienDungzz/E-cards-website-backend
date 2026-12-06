export const loginSchema = {
  body: { type: 'object', required: ['email', 'password'], additionalProperties: false, properties: {
    email: { type: 'string', format: 'email', maxLength: 254 }, password: { type: 'string', minLength: 1, maxLength: 128 }
  } }
};
export const emptySessionBody = { body: { type: 'object', additionalProperties: false, properties: {} } };
