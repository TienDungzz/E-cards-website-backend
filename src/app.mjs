import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import { loadConfig } from './config.mjs';
import { createDatabase } from './infrastructure/database.mjs';
import { installErrorHandling } from './http/errors.mjs';
import { registerHealthRoutes } from './http/health.mjs';

export function buildApp({ config = loadConfig(), database, logger } = {}) {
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
  installErrorHandling(app);
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-Id', request.id);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', 'no-store');
    return payload;
  });
  registerHealthRoutes(app, db);
  app.addHook('onClose', async () => { if (db) await db.close(); });
  return app;
}
