import { enrollmentVerificationSchema } from './enrollment.js';
import { mfaLoginSchema } from './mfa.js';

const uuid = { type: 'string', format: 'uuid' };
const token = { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' };
const capability = { request_id: uuid, setup_token: token };
const reset = { ticket: { type: 'string', pattern: '^[A-Za-z0-9_-]{3,80}$' },
  reason: { type: 'string', enum: ['lost_device', 'device_replacement'] } };
const params = { type: 'object', required: ['id'], additionalProperties: false, properties: { id: uuid } };

export const setupStatusSchema = { body: { type: 'object', required: ['request_id', 'setup_token'], additionalProperties: false, properties: capability } };
export const setupOptionsSchema = { body: { type: 'object', required: ['request_id', 'setup_token', 'password'], additionalProperties: false,
  properties: { ...capability, password: { type: 'string', minLength: 1, maxLength: 128 }, label: { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' } } } };
export const setupVerificationSchema = { body: { type: 'object', required: ['request_id', 'setup_token', 'challenge_id', 'enrollment_token', 'response'], additionalProperties: false,
  properties: { ...capability, challenge_id: uuid, enrollment_token: token, response: enrollmentVerificationSchema.body.properties.response } } };
export const supportOptionsSchema = { params, body: { type: 'object', required: ['ticket', 'reason'], additionalProperties: false, properties: reset } };
export const supportVerificationSchema = { params, body: { type: 'object', required: ['ticket', 'reason', 'challenge_id', 'reset_token', 'response'], additionalProperties: false,
  properties: { ...reset, challenge_id: uuid, reset_token: token, response: mfaLoginSchema.body.properties.response } } };
