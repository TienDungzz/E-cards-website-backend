import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { createDatabase } from '../src/infrastructure/database.mjs';
import { migrate, readMigrations } from '../src/infrastructure/migrations.mjs';

let database;
try {
  if (!process.env.MIGRATION_DATABASE_URL) throw new Error('Migration credentials are required.');
  const config = loadConfig({ ...process.env, DATABASE_URL: process.env.MIGRATION_DATABASE_URL }, { requireRedis: false });
  database = createDatabase(config);
  const count = await migrate(database, readMigrations(fileURLToPath(new URL('../migrations', import.meta.url))));
  console.log(`Applied ${count} migrations.`);
} catch {
  process.stderr.write('Migration failed; verify migration credentials, history and database state.\n');
  process.exitCode = 1;
} finally {
  if (database) await database.close();
}
