export function registerHealthRoutes(app, database) {
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (request, reply) => {
    if (!database) {
      return reply.code(503).send({ error: { code: 'NOT_READY', message: 'Database is not configured', request_id: request.id } });
    }
    try {
      await database.check();
      return { data: { status: 'ready', checks: { database: 'ok' } } };
    } catch {
      return reply.code(503).send({ error: { code: 'NOT_READY', message: 'Dependency unavailable', request_id: request.id } });
    }
  });
}
