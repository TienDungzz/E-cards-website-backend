import { setRefreshCookie } from '../../middlewares/auth-http.mjs';

export function enrollmentController(service, settings) {
  return {
    async options(request) {
      return { data: await service.begin(request.identity, request.body, request.headers.origin) };
    },
    async verify(request, reply) {
      const data = await service.finish(request.identity, request.body, request.headers.origin);
      setRefreshCookie(reply, settings, '', new Date());
      return reply.code(201).send({ data });
    }
  };
}
