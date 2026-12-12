export const mfaLoginSchema = { body: { type: 'object', required: ['challenge_id', 'login_token', 'response'], additionalProperties: false, properties: {
  challenge_id: { type: 'string', format: 'uuid' }, login_token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
  response: { type: 'object', required: ['id', 'rawId', 'type', 'response', 'clientExtensionResults'], additionalProperties: false, properties: {
    id: { type: 'string', minLength: 1, maxLength: 1400 }, rawId: { type: 'string', minLength: 1, maxLength: 1400 },
    type: { const: 'public-key', type: 'string' }, authenticatorAttachment: { type: 'string', enum: ['platform', 'cross-platform'] },
    clientExtensionResults: { type: 'object' },
    response: { type: 'object', required: ['clientDataJSON', 'authenticatorData', 'signature'], additionalProperties: false, properties: {
      clientDataJSON: { type: 'string', maxLength: 8192 }, authenticatorData: { type: 'string', maxLength: 8192 },
      signature: { type: 'string', maxLength: 2048 }, userHandle: { type: ['string', 'null'], maxLength: 1024 }
    } }
  } }
} } };
