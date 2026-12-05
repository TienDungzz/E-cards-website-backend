import { SessionError } from '../../utils/auth/errors.mjs';
import { refreshCookie, setRefreshCookie } from '../../middlewares/auth-http.mjs';

export function refreshController(service, settings) {
  return {
    async refresh(request, reply) {
      try {
        const result = await service.refresh(refreshCookie(request, settings));
        setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
        return reply.send({ data: result.data });
      } catch (error) {
        if (error instanceof SessionError && error.authStatus === 401) setRefreshCookie(reply, settings);
        throw error;
      }
    },
    async logout(request, reply) {
      await service.logout(refreshCookie(request, settings));
      setRefreshCookie(reply, settings);
      return reply.code(204).send();
    },
    async logoutAll(request, reply) {
      await service.logoutAll(request.identity);
      setRefreshCookie(reply, settings);
      return reply.code(204).send();
    }
  };
}
