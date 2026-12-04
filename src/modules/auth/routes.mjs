import { authRepository } from './repository.mjs';
import { authService } from './service.mjs';
import { registrationSchema, verificationSchema } from './schemas.mjs';
import { registerPasswordResetRoutes } from './password-reset.mjs';

export function registerAuthRoutes(app, database, config) {
  registerPasswordResetRoutes(app, database, config);
  const service = authService(authRepository(database), config.email);
  const available = async () => {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  app.post('/api/v1/auth/register', { schema: registrationSchema, preHandler: available }, async (request, reply) => {
    const result = await service.register(request.body);
    return reply.code(201).send({ data: result });
  });
  app.post('/api/v1/auth/verify-email', { schema: verificationSchema, preHandler: available }, async (request, reply) => {
    await service.verifyEmail(request.body.token);
    return reply.code(204).send();
  });
}
