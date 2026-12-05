import { setRefreshCookie } from '../../middlewares/auth-http.mjs';

export function mfaController(verify, settings) {
  return {
    async verify(request, reply) {
      const result = await verify(request.body, request.headers.origin);
      setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
      return reply.send({ data: result.data });
    }
  };
}
