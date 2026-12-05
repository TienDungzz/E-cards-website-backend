import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/index.mjs';
import { createDatabase } from '../src/infrastructure/database.mjs';
import { secretValue } from '../src/infrastructure/secrets.mjs';
import { migrate, readMigrations } from '../src/infrastructure/migrations.mjs';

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
