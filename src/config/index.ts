import type { AppConfig, EnvironmentValues, Environment, LogLevel, RedisSettings } from '../types.js';
import { secretValue } from '../infrastructure/secrets.js';
import { emailSettings } from './email.js';
import { sessionSettings } from './auth.js';
import { reauthSecret } from './reauth.js';

function integer(value: string | undefined, fallback: number, name: string, max = 65535) {
  // Validate the raw text so values such as "1e3", "0x10" or " 5" are not silently coerced.
  const raw = value === undefined || value === '' ? String(fallback) : value;
  const result = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(result) || result < 1 || result > max) {
    throw new Error(`${name} must be a positive integer no greater than ${max}.`);
  }
  return result;
}

function redisSettings(env: EnvironmentValues, environment: Environment, required: boolean): RedisSettings {
  const redisUrl = env.REDIS_URL || undefined;
  if (redisUrl) {
    let url;
    try { url = new URL(redisUrl); } catch { throw new Error('REDIS_URL is invalid.'); }
    if (!['redis:', 'rediss:'].includes(url.protocol)) throw new Error('REDIS_URL is invalid.');
    if (url.protocol === 'redis:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      throw new Error('Remote Redis requires verified TLS.');
    }
  }
  const secret = secretValue(env, 'RATE_LIMIT_KEY_SECRET');
  if (secret && secret.length < 32) throw new Error('RATE_LIMIT_KEY_SECRET must have at least 32 characters.');
  if (required && ['staging', 'production'].includes(environment) && (!redisUrl || !secret)) {
    throw new Error('REDIS_URL and RATE_LIMIT_KEY_SECRET are required outside local/test.');
  }
  const queuePrefix = env.QUEUE_PREFIX || `ecards-${environment}`;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(queuePrefix)) throw new Error('QUEUE_PREFIX is invalid.');
  return { redisUrl, rateLimitKeySecret: secret, queuePrefix, redisCaPath: env.REDIS_CA_CERT_PATH || undefined,
    redisTimeoutMs: integer(env.REDIS_TIMEOUT_MS, 1000, 'REDIS_TIMEOUT_MS', 5000),
    workerConcurrency: integer(env.WORKER_CONCURRENCY, 2, 'WORKER_CONCURRENCY', 10) };
}

export function loadConfig(env: EnvironmentValues = process.env, { requireRedis = true } = {}): Readonly<AppConfig> {
  const environment = env.APP_ENV || 'local';
  if (!isEnvironment(environment)) throw new Error('APP_ENV is invalid.');
  const databaseUrl = secretValue(env, 'DATABASE_URL');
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
  if (!isLogLevel(logLevel)) throw new Error('LOG_LEVEL is invalid.');
  return Object.freeze({
    environment,
    host: env.HOST || '127.0.0.1',
    port: integer(env.PORT, 3000, 'PORT'),
    logLevel,
    databaseUrl,
    databaseCaPath: env.DATABASE_CA_CERT_PATH || undefined,
    databasePoolSize: integer(env.DATABASE_POOL_SIZE, 5, 'DATABASE_POOL_SIZE', 20),
    databaseTimeoutMs: integer(env.DATABASE_TIMEOUT_MS, 3000, 'DATABASE_TIMEOUT_MS', 30000),
    databaseTransactionTimeoutMs: integer(env.DATABASE_TRANSACTION_TIMEOUT_MS, 10000, 'DATABASE_TRANSACTION_TIMEOUT_MS', 60000),
    databaseIdleTransactionTimeoutMs: integer(env.DATABASE_IDLE_TRANSACTION_TIMEOUT_MS, 5000, 'DATABASE_IDLE_TRANSACTION_TIMEOUT_MS', 30000),
    bodyLimit: integer(env.BODY_LIMIT_BYTES, 262144, 'BODY_LIMIT_BYTES', 1048576),
    email: emailSettings(env, environment),
    auth: sessionSettings(env, environment),
    reauthBindingSecret: reauthSecret(env),
    ...redisSettings(env, environment, requireRedis)
  });
}

function isEnvironment(value: string): value is Environment {
  return ['local', 'test', 'staging', 'production'].includes(value);
}

function isLogLevel(value: string): value is LogLevel {
  return ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(value);
}
