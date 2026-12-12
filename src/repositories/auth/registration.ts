import type { Database } from '../../types.js';
import type { RegistrationMaterial } from '../../types/auth.js';
import { enqueueOutbox } from '../../infrastructure/outbox.js';
import { safe } from './sessions.js';

async function register(database: Database, input: RegistrationMaterial) {
  await database.transaction(async client => {
    const result = await client.query(`INSERT INTO public.users(id,email,password_hash,display_name)
      VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [input.userId, input.email, input.passwordHash, input.displayName]);
    if (!result.rows.length) return;
    await client.query(`INSERT INTO public.auth_tokens(id,user_id,purpose,token_hash,expires_at)
      VALUES($1,$2,'verify_email',$3,clock_timestamp()+interval '30 minutes')`, [input.tokenId, input.userId, input.tokenHash]);
    await client.query(`INSERT INTO public.email_delivery_intents(id,user_id,auth_token_id,purpose,expires_at,payload_ciphertext)
      SELECT $1,user_id,id,purpose,expires_at,$3 FROM public.auth_tokens WHERE id=$2`, [input.intentId, input.tokenId, input.ciphertext]);
    await enqueueOutbox(client, { type: 'email.send', aggregateId: input.intentId, deduplicationKey: `email:${input.intentId}` });
  });
}

async function verifyEmail(database: Database, hash: string) {
  const target = (await database.query<{ user_id: string }>("SELECT user_id FROM public.auth_tokens WHERE token_hash=$1 AND purpose='verify_email'", [hash])).rows[0];
  if (!target) return false;
  return database.transaction(async client => {
    await client.query('SELECT id FROM public.users WHERE id=$1 FOR UPDATE', [target.user_id]);
    const { rows } = await client.query<{ id: string; user_id: string }>(`SELECT t.id,t.user_id FROM public.auth_tokens t JOIN public.users u ON u.id=t.user_id
      WHERE t.token_hash=$1 AND t.purpose='verify_email' AND t.used_at IS NULL
      AND t.expires_at>clock_timestamp() AND u.status='active' FOR UPDATE OF t,u`, [hash]);
    const row = rows[0];
    if (!row) return false;
    const consumed = await client.query(`UPDATE public.auth_tokens SET used_at=clock_timestamp()
      WHERE id=$1 AND used_at IS NULL AND expires_at>clock_timestamp() RETURNING id`, [row.id]);
    if (!consumed.rows.length) return false;
    await client.query('UPDATE public.users SET email_verified_at=COALESCE(email_verified_at,clock_timestamp()),updated_at=clock_timestamp() WHERE id=$1', [row.user_id]);
    await client.query(`UPDATE public.email_delivery_intents SET payload_ciphertext=NULL,status='expired',lease_until=NULL,updated_at=clock_timestamp()
      WHERE auth_token_id=$1 AND status IN ('pending','sending')`, [row.id]);
    return true;
  });
}

// Database outages map to 503 DEPENDENCY_UNAVAILABLE like the other auth repositories, not a generic 500.
export function authRepository(database: Database | undefined) {
  return { register: safe(database, register), verifyEmail: safe(database, verifyEmail) };
}
