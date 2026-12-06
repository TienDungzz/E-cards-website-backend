import type { Database, Migration } from '../types.js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function readMigrations(directory: string | URL): Migration[] {
  if (directory instanceof URL) directory = fileURLToPath(directory);
  return fs.readdirSync(directory).filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort().map(name => {
    const sql = fs.readFileSync(path.join(directory, name), 'utf8');
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  });
}

export async function migrate(database: Database, migrations: readonly Migration[]): Promise<number> {
  return database.transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ecards-schema-migrations'))");
    await client.query('CREATE SCHEMA IF NOT EXISTS ecards_meta');
    await client.query(`CREATE TABLE IF NOT EXISTS ecards_meta.schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )`);
    const { rows } = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM ecards_meta.schema_migrations ORDER BY name');
    const applied = new Map(rows.map(row => [row.name, row.checksum]));
    for (const row of rows) {
      if (!migrations.some(item => item.name === row.name && item.checksum === row.checksum)) {
        throw new Error('Applied migration is missing or modified.');
      }
    }
    const pending = migrations.filter(item => !applied.has(item.name));
    if (pending.some(item => rows.some(row => row.name > item.name))) throw new Error('Out-of-order migration.');
    for (const item of pending) {
      await client.query(item.sql);
      await client.query('INSERT INTO ecards_meta.schema_migrations (name, checksum) VALUES ($1, $2)', [item.name, item.checksum]);
    }
    return pending.length;
  });
}
