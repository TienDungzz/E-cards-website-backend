import type { FastifyInstance } from 'fastify';
import type { credentialController } from '../../controllers/auth/credentials.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import type { CredentialOptionsInput, PasswordChangeInput } from '../../types/reauth.js';
import type { EnrollmentVerification } from '../../types/auth.js';
import { credentialOptionsSchema, credentialVerificationSchema, credentialRevokeSchema, passwordChangeSchema } from '../../validation/auth/reauth.js';

export function registerCredentialRoutes(app: FastifyInstance, controller: ReturnType<typeof credentialController>, guards: ReturnType<typeof createAuthGuards>) {
  const proof = [app.authorization.authenticated, guards.browserProof];
  app.get('/api/v1/me/mfa/credentials', { preHandler: app.authorization.authenticated }, controller.list);
  app.post<{ Body: CredentialOptionsInput }>('/api/v1/me/mfa/credentials/registration-options', { schema: credentialOptionsSchema, preHandler: proof }, controller.options);
  app.post<{ Body: EnrollmentVerification }>('/api/v1/me/mfa/credentials/registration-verifications', { schema: credentialVerificationSchema, preHandler: proof }, controller.verify);
  app.delete<{ Params: { id: string }; Body: { version: string } }>('/api/v1/me/mfa/credentials/:id', { schema: credentialRevokeSchema, preHandler: proof }, controller.revoke);
  app.post<{ Body: PasswordChangeInput }>('/api/v1/me/password', { schema: passwordChangeSchema, preHandler: proof }, controller.password);
}
