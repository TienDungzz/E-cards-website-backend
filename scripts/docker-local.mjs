import { randomBytes, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../.docker-local/', import.meta.url));
fs.mkdirSync(root, { recursive: true, mode: 0o700 });
function initialize(name, value) {
  const target = new URL(name, new URL('../.docker-local/', import.meta.url));
  if (!fs.existsSync(target)) fs.writeFileSync(target, value, { mode: 0o600, flag: 'wx' });
  return fs.readFileSync(target, 'utf8').trim();
}
const password = initialize('postgres-password', randomBytes(32).toString('hex'));
initialize('database-url', `postgresql://ecards:${password}@postgres:5432/ecards_local`);
initialize('rate-limit-key', randomBytes(32).toString('hex'));
initialize('reauth-binding-key', randomBytes(32).toString('hex'));
const privatePath = new URL('../.docker-local/jwt-private.pem', import.meta.url);
const publicPath = new URL('../.docker-local/jwt-public.pem', import.meta.url);
if (fs.existsSync(privatePath) !== fs.existsSync(publicPath)) throw new Error('Local JWT key pair is incomplete; restore it before restarting.');
if (!fs.existsSync(privatePath)) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 3072,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  initialize('jwt-private.pem', pair.privateKey);
  initialize('jwt-public.pem', pair.publicKey);
}
console.log('Docker-local credentials initialized. Real .env and ca.pem were not read or modified.');
