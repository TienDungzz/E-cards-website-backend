import type { EnvironmentValues } from '../types.js';
import { readFileSync } from 'node:fs';

export function secretValue(env: EnvironmentValues, name: string): string | undefined {
  const value = env[name];
  const path = env[`${name}_FILE`];
  if (value && path) throw new Error(`${name} must use either a value or a file.`);
  if (!path) return value || undefined;
  try {
    const result = readFileSync(path, 'utf8').trim();
    if (!result) throw new Error();
    return result;
  } catch { throw new Error(`${name} secret file is unavailable or empty.`); }
}
