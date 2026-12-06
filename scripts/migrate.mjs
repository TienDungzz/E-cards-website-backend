import { fileURLToPath } from 'node:url';
import { loadConfig } from '../dist/config/index.js';
import { createDatabase } from '../dist/infrastructure/database.js';
import { secretValue } from '../dist/infrastructure/secrets.js';
import { migrate, readMigrations } from '../dist/infrastructure/migrations.js';

let database;
try {
  const url = secretValue(process.env, 'MIGRATION_DATABASE_URL');
  if (!url) throw new Error('Migration credentials are required.');
  const config = loadConfig({ ...process.env, DATABASE_URL: url, DATABASE_URL_FILE: undefined }, { requireRedis: false });
  database = createDatabase(config);
  const count = await migrate(database, readMigrations(fileURLToPath(new URL('../migrations', import.meta.url))));
  console.log(`Applied ${count} migrations.`);
} catch {
  process.stderr.write('Migration failed; verify migration credentials, history and database state.\n');
  process.exitCode = 1;
} finally {
  if (database) await database.close();
}
