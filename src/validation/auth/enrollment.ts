export const enrollmentOptionsSchema = { body: { type: 'object', required: ['password'], additionalProperties: false, properties: {
  password: { type: 'string', minLength: 1, maxLength: 256 }, label: { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' }
} } };

export const enrollmentVerificationSchema = { body: { type: 'object', required: ['challenge_id', 'enrollment_token', 'response'], additionalProperties: false, properties: {
  challenge_id: { type: 'string', format: 'uuid' }, enrollment_token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
  response: { type: 'object', required: ['id', 'rawId', 'type', 'response', 'clientExtensionResults'], additionalProperties: false, properties: {
    id: { type: 'string', minLength: 1, maxLength: 1400, pattern: '^[A-Za-z0-9_-]+$' },
    rawId: { type: 'string', minLength: 1, maxLength: 1400, pattern: '^[A-Za-z0-9_-]+$' },
    type: { type: 'string', const: 'public-key' }, authenticatorAttachment: { type: 'string', enum: ['platform', 'cross-platform'] },
    clientExtensionResults: { type: 'object' },
    response: { type: 'object', required: ['clientDataJSON', 'attestationObject'], additionalProperties: false, properties: {
      clientDataJSON: { type: 'string', minLength: 1, maxLength: 8192 }, attestationObject: { type: 'string', minLength: 1, maxLength: 32768 },
      transports: { type: 'array', maxItems: 8, uniqueItems: true, items: { type: 'string', enum: ['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb'] } },
      publicKey: { type: 'string', maxLength: 8192 }, publicKeyAlgorithm: { type: 'integer' }, authenticatorData: { type: 'string', maxLength: 8192 }
    } }
  } }
} } };
