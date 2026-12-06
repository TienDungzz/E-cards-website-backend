import type { PoolConfig } from 'pg';
import type { AppConfig, Database, QueryClient, SqlRow } from '../types.js';
import fs from 'node:fs';
import pg from 'pg';

export function requiredRow<Row>(rows: readonly Row[]): Row {
  const row = rows[0];
  if (row === undefined) throw new Error('Expected database row is missing.');
  return row;
}

export function databaseOptions(config: AppConfig): PoolConfig {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required.');
  const url = new URL(config.databaseUrl);
  const mode = url.searchParams.get('sslmode');
  if (mode && !['require', 'verify-ca', 'verify-full'].includes(mode)) {
    throw new Error('DATABASE_URL cannot disable TLS certificate verification.');
  }
  for (const key of ['ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat', 'sslnegotiation',
    'options', 'statement_timeout', 'query_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout']) {
    if (url.searchParams.has(key)) throw new Error('Use server-managed PostgreSQL TLS options.');
  }
  url.searchParams.delete('sslmode');
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(config.databaseCaPath ? { ca: fs.readFileSync(config.databaseCaPath, 'utf8') } : {}) },
    max: config.databasePoolSize,
    connectionTimeoutMillis: config.databaseTimeoutMs,
    idleTimeoutMillis: 30000,
    statement_timeout: config.databaseTimeoutMs,
    query_timeout: config.databaseTimeoutMs,
    options: `-c transaction_timeout=${config.databaseTransactionTimeoutMs} -c idle_in_transaction_session_timeout=${config.databaseIdleTransactionTimeoutMs}`,
    application_name: `ecards-api-${config.environment}`
  };
}

export function createDatabase(config: AppConfig, Pool = pg.Pool): Database {
  const pool = new Pool(databaseOptions(config));
  pool.on('error', () => { /* Readiness reports failures without logging credentials. */ });
  pool.on('connect', client => {
    client.on('error', () => { /* Checked-out connections can also fail after a server timeout. */ });
  });
  return {
    query: <Row extends SqlRow>(text: string, values?: unknown[]) => pool.query<Row>(text, values),
    check: async () => { await pool.query('SELECT 1'); },
    close: () => pool.end(),
    async transaction<T>(callback: (client: QueryClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      let releaseError: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError instanceof Error ? rollbackError : new Error('Rollback failed.'); }
        throw error;
      } finally {
        client.release(releaseError);
      }
    }
  };
}
