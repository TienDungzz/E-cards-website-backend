import { authService } from '../services/auth/registration.mjs';
import { authRepository } from '../repositories/auth/registration.mjs';
import { sessionService } from '../services/auth/sessions.mjs';
import { sessionRepository, safe } from '../repositories/auth/sessions.mjs';
import { refreshService } from '../services/auth/refresh.mjs';
import { refreshRepository } from '../repositories/auth/refresh.mjs';
import { passwordResetService } from '../services/auth/password-reset.mjs';
import { passwordResetRepository } from '../repositories/auth/password-reset.mjs';
import { beginMfa, finishMfa } from '../services/auth/mfa/login.mjs';
import { beginEnrollment } from '../services/auth/mfa/enrollment-options.mjs';
import { finishEnrollment } from '../services/auth/mfa/enrollment-verification.mjs';
import { catalogService } from '../services/catalog.mjs';
import { catalogRepository } from '../repositories/catalog.mjs';
import { registrationController } from './auth/registration.mjs';
import { sessionController } from './auth/sessions.mjs';
import { refreshController } from './auth/refresh.mjs';
import { passwordResetController } from './auth/password-reset.mjs';
import { mfaController } from './auth/mfa.mjs';
import { enrollmentController } from './auth/enrollment.mjs';
import { catalogController } from './catalog.mjs';
import { healthController } from './health.mjs';

// Composition only: individual controllers receive use cases, not database clients.
export function createControllers(database, redis, config) {
  const settings = config.auth;
  const sessions = sessionService(sessionRepository(database), settings, (user, origin) => beginMfa(database, settings, user, origin));
  const begin = safe(database, beginEnrollment), finish = safe(database, finishEnrollment);
  return {
    registration: registrationController(authService(authRepository(database), config.email)),
    sessions: sessionController(sessions, settings),
    refresh: refreshController(refreshService(refreshRepository(database), settings), settings),
    passwordReset: passwordResetController(passwordResetService(passwordResetRepository(database), config.email), settings),
    mfa: mfaController((input, origin) => finishMfa(database, settings, input, origin), settings),
    enrollment: enrollmentController({
      begin: (identity, input, origin) => begin(settings, identity, input, origin),
      finish: (identity, input, origin) => finish(settings, identity, input, origin)
    }, settings),
    catalog: catalogController(catalogService(catalogRepository(database))),
    health: healthController(database, redis)
  };
}
