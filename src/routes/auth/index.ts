import type { FastifyInstance } from 'fastify';
import type { createControllers } from '../../controllers/index.js';
import type { createAuthGuards } from '../../middlewares/auth-guards.js';
import { registerRegistrationRoutes } from './registration.js';
import { registerPasswordResetRoutes } from './password-reset.js';
import { registerSessionRoutes } from './sessions.js';
import { registerRefreshRoutes } from './refresh.js';
import { registerMfaLoginRoutes } from './mfa.js';
import { registerEnrollmentRoutes } from './enrollment.js';
import { registerSetupRoutes } from './mfa-setup.js';
import { registerSupportRoutes } from './mfa-support.js';
import { registerReauthRoutes } from './reauth.js';
import { registerCredentialRoutes } from './credentials.js';
import { registerSessionManagementRoutes } from './session-management.js';

export function registerAuthRoutes(app: FastifyInstance, controllers: ReturnType<typeof createControllers>, guards: ReturnType<typeof createAuthGuards>) {
  registerRegistrationRoutes(app, controllers.registration, guards);
  registerPasswordResetRoutes(app, controllers.passwordReset, guards);
  registerSessionRoutes(app, controllers.sessions, guards);
  registerRefreshRoutes(app, controllers.refresh, guards);
  registerMfaLoginRoutes(app, controllers.mfa, guards);
  registerEnrollmentRoutes(app, controllers.enrollment, guards);
  registerSetupRoutes(app, controllers.setup, guards);
  registerSupportRoutes(app, controllers.support, guards);
  registerReauthRoutes(app, controllers.reauth, guards);
  registerCredentialRoutes(app, controllers.credentials, guards);
  registerSessionManagementRoutes(app, controllers.sessionManagement, guards);
}
