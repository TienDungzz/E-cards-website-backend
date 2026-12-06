import type { AppConfig, RedisPort } from '../types.js';
import { Redis } from 'ioredis';
import { readFileSync } from 'node:fs';

export function createRedis(config: AppConfig, { worker = false } = {}) {
  if (!config.redisUrl) return undefined;
  const client = new Redis(config.redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: worker,
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: config.redisTimeoutMs,
    ...(!worker ? { commandTimeout: config.redisTimeoutMs } : {}),
    retryStrategy: attempt => Math.min(attempt * 200, 3000),
    ...(config.redisUrl.startsWith('rediss:') ? { tls: {
      rejectUnauthorized: true,
      ...(config.redisCaPath ? { ca: readFileSync(config.redisCaPath, 'utf8') } : {})
    } } : {})
  });
  client.on('error', () => { /* Callers return safe errors; never log Redis connection strings. */ });
  return client;
}

export async function redisCommand<T>(client: RedisPort | undefined, callback: (redis: RedisPort) => Promise<T>): Promise<T> {
  if (!client || client.status !== 'ready') throw new Error('Redis unavailable.');
  return callback(client);
}
