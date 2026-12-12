import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessionCursor, encodeSessionCursor } from '../dist/utils/auth/session-cursor.js';

test('session cursor accepts canonical UUID encoding and rejects malformed or ambiguous bytes', () => {
  const id = 'abcdef12-3456-4789-8abc-def123456789', encoded = encodeSessionCursor(id);
  assert.equal(sessionCursor(encoded), id);
  assert.equal(sessionCursor(undefined), null);
  for (const value of ['', encoded + '=', 'A'.repeat(48), encodeSessionCursor(id.toUpperCase()), encodeSessionCursor(id.replaceAll('-', '_')), 'x'.repeat(1000)]) {
    assert.throws(() => sessionCursor(value), { authCode: 'INVALID_CURSOR', authStatus: 400 });
  }
});
