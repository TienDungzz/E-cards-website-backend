function integer(value, fallback, name, max = 65535) {
  const result = value === undefined || value === '' ? fallback : Number(value);
  if (!/^\d+$/.test(String(result)) || !Number.isSafeInteger(result) || result < 1 || result > max) {
    throw new Error(`${name} must be a positive integer no greater than ${max}.`);
  }
  return result;
}

export function loadConfig(env = process.env) {
  const environment = env.APP_ENV || 'local';
  if (!['local', 'staging', 'production', 'test'].includes(environment)) throw new Error('APP_ENV is invalid.');
  const databaseUrl = env.DATABASE_URL || undefined;
  if (['staging', 'production'].includes(environment) && !databaseUrl) {
    throw new Error('DATABASE_URL is required outside local/test.');
  }
  if (databaseUrl) {
    let url;
    try { url = new URL(databaseUrl); } catch { throw new Error('DATABASE_URL is invalid.'); }
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
      throw new Error('DATABASE_URL must identify a PostgreSQL host and database.');
    }
  }
  const logLevel = env.LOG_LEVEL || 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel)) throw new Error('LOG_LEVEL is invalid.');
  return Object.freeze({
    environment,
    host: env.HOST || '127.0.0.1',
    port: integer(env.PORT, 3000, 'PORT'),
    logLevel,
    databaseUrl,
    databaseCaPath: env.DATABASE_CA_CERT_PATH || undefined,
    databasePoolSize: integer(env.DATABASE_POOL_SIZE, 5, 'DATABASE_POOL_SIZE', 20),
    databaseTimeoutMs: integer(env.DATABASE_TIMEOUT_MS, 3000, 'DATABASE_TIMEOUT_MS', 30000),
    bodyLimit: integer(env.BODY_LIMIT_BYTES, 262144, 'BODY_LIMIT_BYTES', 1048576)
  });
}
