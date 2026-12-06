import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const scrypt = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scryptCallback(password, salt, 64, options, (error, result) => { if (error) reject(error); else resolve(result); });
});
let active = 0;
const options = Object.freeze({ N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });

async function derive(password: string, salt: Buffer) {
  if (active >= 2) throw Object.assign(new Error('Password service busy.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  active++;
  try { return await scrypt(password, salt); } finally { active--; }
}

export async function hashPassword(password: unknown) {
  if (typeof password !== 'string' || [...password].length < 15 || [...password].length > 128 || Buffer.byteLength(password) > 512) {
    throw new Error('Password length is invalid.');
  }
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt:1:131072:8:1:${salt.toString('base64url')}:${hash.toString('base64url')}`;
}

export async function verifyPassword(password: unknown, encoded: unknown) {
  if (typeof password !== 'string' || [...password].length > 128 || Buffer.byteLength(password) > 512) return false;
  const parts = String(encoded).split(':');
  if (parts.length !== 7 || parts.slice(0, 5).join(':') !== 'scrypt:1:131072:8:1') return false;
  if (!/^[a-zA-Z0-9_-]{22}$/.test(parts[5] || '') || !/^[a-zA-Z0-9_-]{86}$/.test(parts[6] || '')) return false;
  const actual = await derive(password, Buffer.from(parts[5] || '', 'base64url'));
  return timingSafeEqual(actual, Buffer.from(parts[6] || '', 'base64url'));
}
