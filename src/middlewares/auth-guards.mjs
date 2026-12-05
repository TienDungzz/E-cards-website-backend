import { requireBrowserProof } from './auth-http.mjs';

export function createAuthGuards(database, settings) {
  const available = async () => {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  };
  return {
    database: available,
    browser: async request => {
      if (!settings.enabled) throw Object.assign(new Error('Auth unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
      await available();
      requireBrowserProof(request, settings);
    },
    browserProof: async request => requireBrowserProof(request, settings)
  };
}
