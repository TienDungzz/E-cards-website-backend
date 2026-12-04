import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { loadConfig } from './config.mjs';
import { createDatabase } from './infrastructure/database.mjs';
import { installErrorHandling } from './http/errors.mjs';
import { registerHealthRoutes } from './http/health.mjs';
import { createRedis } from './infrastructure/redis.mjs';
import { installRateLimit, redisRateStore } from './security/rate-limit.mjs';
import { registerCatalogRoutes } from './modules/catalog/routes.mjs';
import { registerAuthRoutes } from './modules/auth/routes.mjs';
import { registerSessionRoutes } from './modules/auth/session-routes.mjs';
import { installAuthCors } from './modules/auth/session-http.mjs';
import { installAuthorization } from './security/authorization.mjs';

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
  installAuthCors(app, config.auth);
  installRateLimit(app, config, rateStore ?? redisRateStore(cache));
  installAuthorization(app, db, config);
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-Id', request.id);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', 'no-store');
    return payload;
  });
  registerHealthRoutes(app, db, cache);
  registerCatalogRoutes(app, db);
  registerAuthRoutes(app, db, config);
  registerSessionRoutes(app, db, config);
  app.addHook('onClose', async () => {
    cache?.disconnect();
    if (db) await db.close();
  });
  return app;
}
