import { mfaLoginSchema } from './mfa.js';
import { enrollmentVerificationSchema } from './enrollment.js';

const uuid = { type: 'string', format: 'uuid' };
const token = { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' };
const label = { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' };
const password = { type: 'string', minLength: 15, maxLength: 128 };
const version = { type: 'string', pattern: '^(0|[1-9][0-9]{0,18})$' };
const payload = (properties: object, required: string[]) => ({ type: 'object', additionalProperties: false, required, properties });

export const reauthOptionsSchema = { body: {
  type: 'object', additionalProperties: false, required: ['action', 'resource_id', 'payload'],
  properties: { action: { type: 'string', enum: ['mfa.credentials.add', 'mfa.credentials.revoke', 'account.password.change'] }, resource_id: uuid, payload: { type: 'object' } },
  oneOf: [
    { properties: { action: { const: 'mfa.credentials.add' }, payload: payload({ label }, ['label']) } },
    { properties: { action: { const: 'mfa.credentials.revoke' }, payload: payload({}, []) } },
    { properties: { action: { const: 'account.password.change' }, payload: payload({ password }, ['password']) } }
  ]
} };
export const reauthVerificationSchema = { body: {
  type: 'object', required: ['challenge_id', 'challenge_token'], additionalProperties: false,
  properties: { challenge_id: uuid, challenge_token: token, password: { type: 'string', minLength: 1, maxLength: 128 }, response: mfaLoginSchema.body.properties.response },
  oneOf: [{ required: ['password'], not: { required: ['response'] } }, { required: ['response'], not: { required: ['password'] } }]
} };
export const credentialOptionsSchema = { body: payload({ label, version }, ['label', 'version']) };
export const credentialVerificationSchema = enrollmentVerificationSchema;
export const credentialRevokeSchema = { params: payload({ id: uuid }, ['id']), body: payload({ version }, ['version']) };
export const passwordChangeSchema = { body: payload({ password, version }, ['password', 'version']) };
