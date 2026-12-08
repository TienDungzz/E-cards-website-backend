import type { Database, QueryClient } from '../../types.js';
import type { UserRow, ResetProof } from '../../types/auth.js';
import type { PrepareSecurityNotice } from '../../types/email.js';
import { safe } from './sessions.js';
import { enqueueOutbox } from '../../infrastructure/outbox.js';
import { writeSecurityAudit } from '../security-audit.js';
import { queueSecurityNotice } from '../security-notification.js';

async function expireTokens(client: QueryClient, userId: string) {
  await client.query('UPDATE public.auth_tokens SET used_at=COALESCE(used_at,clock_timestamp()) WHERE user_id=$1', [userId]);
  await client.query(`UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
    WHERE user_id=$1 AND purpose IN ('verify_email','reset_password') AND status IN ('pending','sending')`, [userId]);
}

async function requestReset(database: Database, email: string, prepareProof: (user: UserRow) => ResetProof) {
  await database.transaction(async client => {
    const user = (await client.query<UserRow>(`SELECT * FROM public.users WHERE email=$1 AND status='active'
      AND email_verified_at IS NOT NULL FOR UPDATE`, [email])).rows[0];
    if (!user) return;
    const recent = await client.query(`SELECT id FROM public.auth_tokens WHERE user_id=$1 AND purpose='reset_password'
      AND created_at>clock_timestamp()-interval '60 seconds' LIMIT 1`, [user.id]);
    if (recent.rows.length) return;
    await client.query(`UPDATE public.auth_tokens SET used_at=clock_timestamp()
      WHERE user_id=$1 AND purpose='reset_password' AND used_at IS NULL`, [user.id]);
    await client.query(`UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
      WHERE user_id=$1 AND purpose='reset_password' AND status IN ('pending','sending')`, [user.id]);
    const proof = prepareProof(user);
    await client.query(`INSERT INTO public.auth_tokens(id,user_id,purpose,token_hash,expires_at)
      VALUES($1,$2,'reset_password',$3,clock_timestamp()+interval '30 minutes')`, [proof.tokenId, user.id, proof.tokenHash]);
    await client.query(`INSERT INTO public.email_delivery_intents(id,user_id,auth_token_id,purpose,expires_at,payload_ciphertext)
      SELECT $1,user_id,id,purpose,expires_at,$3 FROM public.auth_tokens WHERE id=$2`, [proof.intentId, proof.tokenId, proof.ciphertext]);
    await enqueueOutbox(client, { type: 'email.send', aggregateId: proof.intentId, deduplicationKey: `email:${proof.intentId}` });
  });
}

async function resetPassword(database: Database, userId: string, hash: string, encoded: string, notice: PrepareSecurityNotice) {
  return database.transaction(async client => {
    const user = (await client.query<UserRow>("SELECT * FROM public.users WHERE id=$1 AND status='active' FOR UPDATE", [userId])).rows[0];
    if (!user) return false;
    const consumed = await client.query(`UPDATE public.auth_tokens SET used_at=clock_timestamp()
      WHERE token_hash=$1 AND purpose='reset_password' AND used_at IS NULL AND expires_at>clock_timestamp() RETURNING id`, [hash]);
    if (!consumed.rows.length) return false;
    await client.query('UPDATE public.users SET password_hash=$2,updated_at=clock_timestamp() WHERE id=$1', [user.id, encoded]);
    await expireTokens(client, user.id);
    const notification = await queueSecurityNotice(client, user, 'password_changed', notice);
    await writeSecurityAudit(client, user.id, user.id, 'auth.password_reset', { notification_status: notification });
    return true;
  });
}

export function passwordResetRepository(database: Database | undefined) {
  return {
    findTarget: safe(database, async (db, hash: string) => (await db.query<{ user_id: string }>("SELECT user_id FROM public.auth_tokens WHERE token_hash=$1 AND purpose='reset_password'", [hash])).rows[0]),
    request: safe(database, requestReset),
    reset: safe(database, resetPassword)
  };
}
