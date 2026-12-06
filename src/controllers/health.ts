import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Database, RedisPort } from '../types.js';
export function healthController(database: Pick<Database, 'check'> | undefined, redis: RedisPort | undefined) {
  return {
    async health() { return { status: 'ok' }; },
    async ready(request: FastifyRequest, reply: FastifyReply) {
      if (!database) {
        return reply.code(503).send({ error: { code: 'NOT_READY', message: 'Database is not configured', request_id: request.id } });
      }
      try {
        await database.check();
        if (!redis || redis.status !== 'ready') throw new Error('Redis unavailable');
        await redis.ping();
        return { data: { status: 'ready', checks: { database: 'ok', redis: 'ok' } } };
      } catch {
        return reply.code(503).send({ error: { code: 'NOT_READY', message: 'Dependency unavailable', request_id: request.id } });
      }
    }
  };
}
