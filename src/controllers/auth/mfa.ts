import type { FastifyRequest, FastifyReply } from 'fastify';
import type { AuthSettings, MfaVerification } from '../../types/auth.js';
import type { finishMfa } from '../../services/auth/mfa/login.js';
import { setRefreshCookie } from '../../middlewares/auth-http.js';

export function mfaController(verify: (input: MfaVerification, origin: string | undefined) => ReturnType<typeof finishMfa>, settings: AuthSettings) {
  return {
    async verify(request: FastifyRequest<{ Body: MfaVerification }>, reply: FastifyReply) {
      const result = await verify(request.body, request.headers.origin);
      setRefreshCookie(reply, settings, result.refreshToken, result.expiresAt);
      return reply.send({ data: result.data });
    }
  };
}
