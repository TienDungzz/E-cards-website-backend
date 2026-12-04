import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from './passwords.mjs';
import { sealPayload } from '../../email/payload.mjs';
import { enqueueOutbox } from '../../infrastructure/outbox.mjs';
import { SessionError } from './session-errors.mjs';
import { setRefreshCookie } from './session-http.mjs';

const digest = token => createHash('sha256').update(token).digest('hex');

async function expireTokens(client, userId) {
  await client.query('UPDATE public.auth_tokens SET used_at=COALESCE(used_at,clock_timestamp()) WHERE user_id=$1', [userId]);
  await client.query(`UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
    WHERE user_id=$1 AND status IN ('pending','sending')`, [userId]);
}

async function requestReset(database, settings, email) {
  if (!settings?.enabled) throw Object.assign(new Error('Email unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
  await database.transaction(async client => {
    const user = (await client.query(`SELECT * FROM public.users WHERE email=$1 AND status='active'
      AND email_verified_at IS NOT NULL FOR UPDATE`, [email.trim().toLowerCase()])).rows[0];
    if (!user) return;
    const recent = await client.query(`SELECT id FROM public.auth_tokens WHERE user_id=$1 AND purpose='reset_password'
      AND created_at>clock_timestamp()-interval '60 seconds' LIMIT 1`, [user.id]);
    if (recent.rows.length) return;
    await client.query(`UPDATE public.auth_tokens SET used_at=clock_timestamp()
      WHERE user_id=$1 AND purpose='reset_password' AND used_at IS NULL`, [user.id]);
    await client.query(`UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
      WHERE user_id=$1 AND purpose='reset_password' AND status IN ('pending','sending')`, [user.id]);
    const token = randomBytes(32).toString('base64url');
    const tokenId = randomUUID();
    const intentId = randomUUID();
    const encrypted = sealPayload({ to: user.email, token }, settings.payloadKey, `email:${intentId}:${user.id}:reset_password`);
    await client.query(`INSERT INTO public.auth_tokens(id,user_id,purpose,token_hash,expires_at)
      VALUES($1,$2,'reset_password',$3,clock_timestamp()+interval '30 minutes')`, [tokenId, user.id, digest(token)]);
    await client.query(`INSERT INTO public.email_delivery_intents(id,user_id,auth_token_id,purpose,expires_at,payload_ciphertext)
      SELECT $1,user_id,id,purpose,expires_at,$3 FROM public.auth_tokens WHERE id=$2`, [intentId, tokenId, encrypted]);
    await enqueueOutbox(client, { type: 'email.send', aggregateId: intentId, deduplicationKey: `email:${intentId}` });
  });
}

async function resetPassword(database, token, password) {
  const hash = digest(token);
  const target = (await database.query("SELECT user_id FROM public.auth_tokens WHERE token_hash=$1 AND purpose='reset_password'", [hash])).rows[0];
  if (!target) throw new SessionError('AUTH_TOKEN_INVALID', 400);
  const encoded = await hashPassword(password);
  const valid = await database.transaction(async client => {
    const user = (await client.query("SELECT id FROM public.users WHERE id=$1 AND status='active' FOR UPDATE", [target.user_id])).rows[0];
    if (!user) return false;
    const consumed = await client.query(`UPDATE public.auth_tokens SET used_at=clock_timestamp()
      WHERE token_hash=$1 AND purpose='reset_password' AND used_at IS NULL AND expires_at>clock_timestamp() RETURNING id`, [hash]);
    if (!consumed.rows.length) return false;
    await client.query('UPDATE public.users SET password_hash=$2,updated_at=clock_timestamp() WHERE id=$1', [user.id, encoded]);
    await expireTokens(client, user.id);
    return true;
  });
  if (!valid) throw new SessionError('AUTH_TOKEN_INVALID', 400);
}

const requestSchema = { body: { type: 'object', required: ['email'], additionalProperties: false,
  properties: { email: { type: 'string', format: 'email', maxLength: 254 } } } };
const resetSchema = { body: { type: 'object', required: ['token', 'password'], additionalProperties: false, properties: {
  token: { type: 'string', pattern: '^[a-zA-Z0-9_-]{43}$' }, password: { type: 'string', minLength: 15, maxLength: 128 }
} } };

export function registerPasswordResetRoutes(app, database, config) {
  const available = async () => { if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' }); };
  app.post('/api/v1/auth/password-reset-requests', { schema: requestSchema, preHandler: available }, async (request, reply) => {
    await requestReset(database, config.email, request.body.email);
    return reply.code(202).send({ data: { status: 'request_received' } });
  });
  app.post('/api/v1/auth/password-resets', { schema: resetSchema, preHandler: available }, async (request, reply) => {
    await resetPassword(database, request.body.token, request.body.password);
    if (config.auth.enabled) setRefreshCookie(reply, config.auth);
    return reply.code(204).send();
  });
}
