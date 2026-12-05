import { beginEnrollment } from './enrollment-options.mjs';
import { finishEnrollment } from './enrollment-verification.mjs';
import { enrollmentOptionsSchema, enrollmentVerificationSchema } from './enrollment-schemas.mjs';
import { requireBrowserProof, setRefreshCookie } from './session-http.mjs';
import { safe } from './session-repository.mjs';

export function registerEnrollmentRoutes(app, database, config) {
  const settings = config.auth;
  const guards = [app.authorization.authenticated, async request => requireBrowserProof(request, settings)];
  const begin = safe(database, beginEnrollment), finish = safe(database, finishEnrollment);
  app.post('/api/v1/auth/mfa/registration-options', { schema: enrollmentOptionsSchema, preHandler: guards }, async request => {
    return { data: await begin(settings, request.identity, request.body, request.headers.origin) };
  });
  app.post('/api/v1/auth/mfa/registration-verifications', { schema: enrollmentVerificationSchema, preHandler: guards }, async (request, reply) => {
    const data = await finish(settings, request.identity, request.body, request.headers.origin);
    setRefreshCookie(reply, settings, '', new Date());
    return reply.code(201).send({ data });
  });
}
