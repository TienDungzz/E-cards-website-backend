import { SessionError } from './errors.js';

export function sessionCursor(value: string | undefined) {
  if (value === undefined) return null;
  if (!/^[A-Za-z0-9_-]{48}$/.test(value)) throw new SessionError('INVALID_CURSOR', 400);
  const id = Buffer.from(value, 'base64url').toString('utf8');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || Buffer.from(id).toString('base64url') !== value) {
    throw new SessionError('INVALID_CURSOR', 400);
  }
  return id;
}

export const encodeSessionCursor = (id: string) => Buffer.from(id).toString('base64url');
