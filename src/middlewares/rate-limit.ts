import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { AppConfig, RedisPort, RateStore } from '../types.js';
import { createHmac, randomBytes } from 'node:crypto';
import { redisCommand } from '../infrastructure/redis.js';

export const consumeScript = `
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
local ttl = redis.call('PTTL', KEYS[1])
if ttl <= 0 then
  count = 0
  redis.call('SET', KEYS[1], '0', 'PX', ARGV[2])
  ttl = tonumber(ARGV[2])
end
if count >= tonumber(ARGV[1]) then return {0, count, ttl} end
count = redis.call('INCR', KEYS[1])
return {1, count, ttl}
`;

export function redisRateStore(client: RedisPort | undefined): RateStore {
  return {
    async consume(key, limit, windowMs) {
      const result = await redisCommand(client, redis => redis.eval(consumeScript, 1, key, limit, windowMs));
      if (!Array.isArray(result) || result.length !== 3 || !result.every(Number.isFinite)) {
        throw new Error('Invalid Redis limiter response.');
      }
      return { allowed: Number(result[0]) === 1, retryAfter: Math.max(1, Math.ceil(Number(result[2]) / 1000)) };
    }
  };
}

export function memoryRateStore({ maxKeys = 10000, clock = Date.now } = {}): RateStore {
  const entries = new Map<string, { count: number; end: number }>();
  return {
    async consume(key, limit, windowMs) {
      const now = clock();
      let entry = entries.get(key);
      if (!entry || entry.end <= now) {
        if (entries.size >= maxKeys) for (const [id, value] of entries) if (value.end <= now) entries.delete(id);
        if (!entries.has(key) && entries.size >= maxKeys) throw new Error('Fallback capacity exhausted.');
        entry = { count: 0, end: now + windowMs };
        entries.set(key, entry);
      }
      const allowed = entry.count < limit;
      if (allowed) entry.count++;
      return { allowed, retryAfter: Math.max(1, Math.ceil((entry.end - now) / 1000)) };
    }
  };
}

export function requestPolicy(request: FastifyRequest) {
  const path = request.routeOptions.url || '';
  if (path.startsWith('/api/v1/billing/webhooks/')) return { name: 'webhook', limit: 300, windowMs: 60000, sensitive: true };
  if (path.startsWith('/api/v1/auth/')) return { name: 'auth', limit: 10, windowMs: 900000, sensitive: true };
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return { name: 'read', limit: 60, windowMs: 60000, sensitive: false };
  return { name: 'write', limit: 10, windowMs: 60000, sensitive: true };
}

export function installRateLimit(app: FastifyInstance, config: AppConfig, store: RateStore, fallback = memoryRateStore()) {
  const secret = config.rateLimitKeySecret || randomBytes(32).toString('hex');
  let lastWarning = 0;
  app.addHook('onRequest', async (request, reply) => {
    if (request.routeOptions.url === '/health' && ['GET', 'HEAD'].includes(request.method)) return;
    const policy = requestPolicy(request);
    const identity = createHmac('sha256', secret).update(request.ip).digest('hex');
    const key = `${config.environment}:rl:${policy.name}:${identity}`;
    let result;
    try { result = await store.consume(key, policy.limit, policy.windowMs); } catch {
      if (Date.now() - lastWarning > 30000) {
        app.log.warn({ code: 'RATE_LIMIT_STORE_UNAVAILABLE' }, 'Redis limiter unavailable');
        lastWarning = Date.now();
      }
      if (policy.sensitive) return unavailable(request, reply);
      try { result = await fallback.consume(key, 10, policy.windowMs); } catch { return unavailable(request, reply); }
    }
    if (!result.allowed) {
      reply.header('Retry-After', result.retryAfter ?? 1);
      return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests', request_id: request.id } });
    }
  });
}

function unavailable(request: FastifyRequest, reply: FastifyReply) {
  return reply.code(503).send({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Rate limiter unavailable', request_id: request.id } });
}
