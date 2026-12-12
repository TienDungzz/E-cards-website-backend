import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../dist/config/index.js';
import { authOrigins } from '../dist/config/auth.js';
import { webauthnSettings } from '../dist/config/webauthn.js';
import { secretValue } from '../dist/infrastructure/secrets.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { provisionMfaSetup } from '../dist/services/auth/mfa/operations.js';
import { parseOperationsSetup } from '../dist/validation/auth/mfa-operations.js';

let database, descriptor, output, written = false;
try {
  const args = process.argv.slice(2);
  if (args.length !== 4 || args[0] !== '--input' || args[2] !== '--output') throw new Error();
  const input = parseOperationsSetup(JSON.parse(fs.readFileSync(args[1], 'utf8')));
  const url = secretValue(process.env, 'MFA_OPERATIONS_DATABASE_URL');
  if (!url) throw new Error();
  const config = loadConfig({ ...process.env, DATABASE_URL: url, DATABASE_URL_FILE: undefined, AUTH_ENABLED: 'false' }, { requireRedis: false });
  const policy = webauthnSettings(process.env, authOrigins(process.env, config.environment));
  output = path.resolve(args[3]);
  descriptor = fs.openSync(output, 'wx', 0o600);
  database = createDatabase(config);
  await provisionMfaSetup(database, input, policy, config.email, result => {
    fs.writeFileSync(descriptor, `${JSON.stringify(result)}\n`);
    fs.fsyncSync(descriptor);
    written = true;
  });
  console.log('MFA setup authorized. Deliver the protected output through the verified support channel; no business session was created.');
} catch {
  process.stderr.write('MFA setup failed. Review operations credentials, input, output ownership and account state; an existing output is never overwritten.\n');
  process.exitCode = 1;
} finally {
  if (descriptor !== undefined) fs.closeSync(descriptor);
  // Remove only the empty file this run created, so a failed run does not block a retry.
  if (descriptor !== undefined && !written && process.exitCode === 1) {
    try { fs.unlinkSync(output); } catch { /* Leave cleanup to the operator. */ }
  }
  if (database) await database.close();
}
