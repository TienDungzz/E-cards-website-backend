import assert from 'node:assert/strict';
import { decodeJwt } from 'jose';
import { origin, auth } from './mfa-setup.mjs';

export const sid = user => decodeJwt(user.token).sid;
export const list = (ctx, user, query = '') => ctx.app.inject({ url: '/api/v1/me/sessions' + query,
  headers: { authorization: `Bearer ${user.token}` } });
export const remove = (ctx, user, id, extra = {}) => ctx.app.inject({ method: 'DELETE', url: `/api/v1/me/sessions/${id}`,
  headers: { authorization: `Bearer ${user.token}`, origin, 'x-csrf-protection': '1', ...extra }, payload: {} });
export const refresh = (ctx, user) => auth(ctx, 'refresh', {}, undefined, { cookie: user.cookie });
export const events = async (ctx, user, action) => (await ctx.database.query('SELECT safe_metadata FROM public.audit_logs WHERE actor_user_id=$1 AND action=$2 ORDER BY created_at,id', [user.id, action])).rows;
export const notices = async (ctx, user, purpose) => (await ctx.database.query('SELECT * FROM public.email_delivery_intents WHERE user_id=$1 AND purpose=$2', [user.id, purpose])).rows;

export async function fault(ctx, table, action) {
  assert.ok(['audit_logs', 'outbox_jobs'].includes(table));
  await ctx.database.query(`CREATE FUNCTION public.fail_session_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated failure'; END; $$;
    CREATE TRIGGER fail_session_test BEFORE INSERT ON public.${table} FOR EACH ROW EXECUTE FUNCTION public.fail_session_test()`);
  try { await action(); } finally {
    await ctx.database.query(`DROP TRIGGER fail_session_test ON public.${table}; DROP FUNCTION public.fail_session_test()`);
  }
}
