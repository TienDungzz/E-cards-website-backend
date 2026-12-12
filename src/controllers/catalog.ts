import type { CatalogService } from '../types.js';
import type { FastifyReply, FastifyRequest } from 'fastify';
export function catalogController(service: CatalogService) {
  return {
    async occasions() { return { data: await service.list('occasions') }; },
    async styles() { return { data: await service.list('styles') }; },
    async templates(request: FastifyRequest<{ Querystring: { limit?: string; cursor?: string } }>) {
      return service.listTemplates(Number(request.query.limit ?? '20'), request.query.cursor);
    },
    async template(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
      const data = await service.findTemplate(request.params.id);
      if (!data) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Template not found', request_id: request.id } });
      return { data };
    }
  };
}
