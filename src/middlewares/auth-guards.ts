import type { FastifyRequest } from 'fastify';
import type { Database } from '../types.js';
import type { AuthSettings } from '../types/auth.js';
import { requireBrowserProof } from './auth-http.js';

export function createAuthGuards(database: Database | undefined, settings: AuthSettings) {
  const available = async () => {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  return {
    database: available,
    browser: async (request: FastifyRequest) => {
      if (!settings.enabled) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      await available();
      requireBrowserProof(request, settings);
    },
    browserProof: async (request: FastifyRequest) => requireBrowserProof(request, settings)
  };
}
