import type { AppOptions } from './types.js';
import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { loadConfig } from './config/index.js';
import { createDatabase } from './infrastructure/database.js';
import { installErrorHandling } from './middlewares/error-handler.js';
import { createRedis } from './infrastructure/redis.js';
import { installRateLimit, redisRateStore } from './middlewares/rate-limit.js';
import { createControllers } from './controllers/index.js';
import { registerRoutes } from './routes/index.js';
import { createAuthGuards } from './middlewares/auth-guards.js';
import { installSecurityHeaders } from './middlewares/security-headers.js';
import { installAuthCors } from './middlewares/auth-http.js';
import { installAuthorization } from './middlewares/authorization.js';

export function buildApp({ config = loadConfig(), database, redis, rateStore, logger }: AppOptions = {}) {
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
  installAuthCors(app, config.auth);
  installRateLimit(app, config, rateStore ?? redisRateStore(cache));
  installAuthorization(app, db, config);
  installSecurityHeaders(app);
  registerRoutes(app, createControllers(db, cache, config), createAuthGuards(db, config.auth));
  app.addHook('onClose', async () => {
    cache?.disconnect();
    if (db) await db.close();
  });
  return app;
}
