export const registrationSchema = {
  body: { type: 'object', required: ['email', 'password'], additionalProperties: false, properties: {
    email: { type: 'string', format: 'email', maxLength: 254 },
    password: { type: 'string', minLength: 15, maxLength: 128 },
    display_name: { type: 'string', minLength: 1, maxLength: 100 }
  } },
  response: { 201: { type: 'object', required: ['data'], additionalProperties: false, properties: {
    data: { type: 'object', required: ['status'], additionalProperties: false,
      properties: { status: { const: 'verification_pending', type: 'string' } } }
  } } }
};

export const verificationSchema = {
  body: { type: 'object', required: ['token'], additionalProperties: false,
    properties: { token: { type: 'string', pattern: '^[a-zA-Z0-9_-]{43}$' } } }
};
