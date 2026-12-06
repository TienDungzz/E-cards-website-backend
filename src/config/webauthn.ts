import type { EnvironmentValues } from '../types.js';
import type { WebauthnSettings } from '../types/auth.js';
export function webauthnSettings(env: EnvironmentValues, origins: string[]): WebauthnSettings {
  const rpId = env.WEBAUTHN_RP_ID;
  if (!rpId) return Object.freeze({ enabled: false });
  if (!/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(rpId) || rpId.length > 253) throw new Error('WEBAUTHN_RP_ID is invalid.');
  const allowed = origins.filter(origin => {
    const host = new URL(origin).hostname;
    return host === rpId || (rpId !== 'localhost' && host.endsWith(`.${rpId}`));
  });
  if (!allowed.length) throw new Error('WebAuthn RP ID must match an auth origin.');
  return Object.freeze({ enabled: true, rpId, origins: allowed });
}
