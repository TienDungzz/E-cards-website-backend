import { setRefreshCookie } from '../../middlewares/auth-http.mjs';

export function sessionController(service, settings) {
  return {
    async login(request, reply) {
      const result = await service.login(request.body, request.headers.origin);
      if (result.pending) return reply.code(202).send({ data: result.pending });
      setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
      return reply.send({ data: result.data });
    },
    async me(request) { return { data: request.identity.user }; }
  };
}
