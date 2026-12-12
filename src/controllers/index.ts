import type { Database, RedisPort, AppConfig } from '../types.js';
import { authService } from '../services/auth/registration.js';
import { authRepository } from '../repositories/auth/registration.js';
import { sessionService } from '../services/auth/sessions.js';
import { sessionRepository, safe } from '../repositories/auth/sessions.js';
import { refreshService } from '../services/auth/refresh.js';
import { refreshRepository } from '../repositories/auth/refresh.js';
import { passwordResetService } from '../services/auth/password-reset.js';
import { passwordResetRepository } from '../repositories/auth/password-reset.js';
import { beginMfa, finishMfa } from '../services/auth/mfa/login.js';
import { beginEnrollment } from '../services/auth/mfa/enrollment-options.js';
import { finishEnrollment } from '../services/auth/mfa/enrollment-verification.js';
import { catalogService } from '../services/catalog.js';
import { catalogRepository } from '../repositories/catalog.js';
import { plansService } from '../services/plans.js';
import { plansRepository } from '../repositories/plans.js';
import { registrationController } from './auth/registration.js';
import { sessionController } from './auth/sessions.js';
import { refreshController } from './auth/refresh.js';
import { passwordResetController } from './auth/password-reset.js';
import { mfaController } from './auth/mfa.js';
import { enrollmentController } from './auth/enrollment.js';
import { catalogController } from './catalog.js';
import { plansController } from './plans.js';
import { healthController } from './health.js';
import { setupService } from '../services/auth/mfa/setup.js';
import { supportService } from '../services/auth/mfa/support.js';
import { setupController } from './auth/mfa-setup.js';
import { supportController } from './auth/mfa-support.js';
import { reauthService } from '../services/auth/reauth.js';
import { credentialService } from '../services/auth/credentials.js';
import { reauthController } from './auth/reauth.js';
import { credentialController } from './auth/credentials.js';
import { sessionManagementService } from '../services/auth/session-management.js';
import { sessionManagementController } from './auth/session-management.js';
import { securityNotice } from '../services/security-notification.js';

// Composition only: individual controllers receive use cases, not database clients.
export function createControllers(database: Database | undefined, redis: RedisPort | undefined, config: AppConfig) {
  const settings = config.auth;
  const sessions = sessionService(sessionRepository(database), settings, (user, origin) => beginMfa(database, settings, user, origin));
  const begin = safe(database, beginEnrollment), finish = safe(database, finishEnrollment);
  return {
    sessionManagement: sessionManagementController(sessionManagementService(database, config.email), settings),
    reauth: reauthController(reauthService(database, config)),
    credentials: credentialController(credentialService(database, config), config),
    setup: setupController(setupService(database, settings, config.email), settings),
    support: supportController(supportService(database, settings, config.email)),
    registration: registrationController(authService(authRepository(database), config.email)),
    sessions: sessionController(sessions, settings),
    refresh: refreshController(refreshService(refreshRepository(database, securityNotice(config.email)), settings), settings),
    passwordReset: passwordResetController(passwordResetService(passwordResetRepository(database), config.email), settings),
    mfa: mfaController((input, origin) => finishMfa(database, settings, input, origin), settings),
    enrollment: enrollmentController({
      begin: (identity, input, origin) => begin(settings, identity, input, origin),
      finish: (identity, input, origin) => finish(settings, identity, input, origin)
    }, settings),
    catalog: catalogController(catalogService(catalogRepository(database))),
    plans: plansController(plansService(plansRepository(database))),
    health: healthController(database, redis)
  };
}
