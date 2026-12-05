import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { loadConfig } from './config/index.mjs';
import { createDatabase } from './infrastructure/database.mjs';
import { installErrorHandling } from './middlewares/error-handler.mjs';
import { createRedis } from './infrastructure/redis.mjs';
import { installRateLimit, redisRateStore } from './middlewares/rate-limit.mjs';
import { createControllers } from './controllers/index.mjs';
import { registerRoutes } from './routes/index.mjs';
import { installSecurityHeaders } from './middlewares/security-headers.mjs';

export function buildApp({ config = loadConfig(), database, redis, rateStore, logger } = {}) {
  const app = Fastify({
    logger: logger ?? { level: config.logLevel },
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    trustProxy: false,
    bodyLimit: config.bodyLimit,
    requestTimeout: 10000,
    connectionTimeout: 10000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } }
  });
  const db = database ?? (config.databaseUrl ? createDatabase(config) : undefined);
  const cache = redis ?? createRedis(config);
  if (cache?.status === 'wait') cache.connect().catch(() => {});
  installErrorHandling(app);
  installRateLimit(app, config, rateStore ?? redisRateStore(cache));
  installSecurityHeaders(app);
  registerRoutes(app, createControllers(db, cache));
  app.addHook('onClose', async () => {
    cache?.disconnect();
    if (db) await db.close();
  });
  return app;
}
