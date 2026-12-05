import { setRefreshCookie } from '../../middlewares/auth-http.mjs';

export function passwordResetController(service, settings) {
  return {
    async request(request, reply) {
      await service.request(request.body.email);
      return reply.code(202).send({ data: { status: 'request_received' } });
    },
    async reset(request, reply) {
      await service.reset(request.body.token, request.body.password);
      if (settings.enabled) setRefreshCookie(reply, settings);
      return reply.code(204).send();
    }
  };
}
