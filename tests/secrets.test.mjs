import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/index.js';
import { secretValue } from '../dist/infrastructure/secrets.js';

test('mounted secrets load without accepting ambiguous or missing credentials', t => {
  const directory = mkdtempSync(join(tmpdir(), 'ecards-secrets-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'url');
  writeFileSync(path, 'postgresql://user:private@localhost/test\n');
  assert.equal(loadConfig({ DATABASE_URL_FILE: path }).databaseUrl, 'postgresql://user:private@localhost/test');
  assert.throws(() => secretValue({ DATABASE_URL: 'private', DATABASE_URL_FILE: path }, 'DATABASE_URL'), /either/);
  assert.throws(() => secretValue({ DATABASE_URL_FILE: join(directory, 'missing') }, 'DATABASE_URL'), /unavailable/);
  writeFileSync(path, '\n');
  assert.throws(() => secretValue({ DATABASE_URL_FILE: path }, 'DATABASE_URL'), /empty/);
});
