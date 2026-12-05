import { registerRegistrationRoutes } from './registration.mjs';
import { registerPasswordResetRoutes } from './password-reset.mjs';
import { registerSessionRoutes } from './sessions.mjs';
import { registerRefreshRoutes } from './refresh.mjs';
import { registerMfaLoginRoutes } from './mfa.mjs';
import { registerEnrollmentRoutes } from './enrollment.mjs';

export function registerAuthRoutes(app, controllers, guards) {
  registerRegistrationRoutes(app, controllers.registration, guards);
  registerPasswordResetRoutes(app, controllers.passwordReset, guards);
  registerSessionRoutes(app, controllers.sessions, guards);
  registerRefreshRoutes(app, controllers.refresh, guards);
  registerMfaLoginRoutes(app, controllers.mfa, guards);
  registerEnrollmentRoutes(app, controllers.enrollment, guards);
}
