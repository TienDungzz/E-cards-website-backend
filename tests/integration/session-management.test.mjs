import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setupFixture, seed, login, auth, password, resetOptions } from '../helpers/mfa-setup.mjs';
import { grant, begin, me, change } from '../helpers/reauth.mjs';
import { sid, list, remove, refresh, events, notices, fault } from '../helpers/session-management.mjs';
import { encodeSessionCursor } from '../../dist/utils/auth/session-cursor.js';
import { buildApp } from '../../dist/app.js';
import { deliverEmail } from '../../dist/services/email.js';

async function pagination(ctx) {
  const owner = await seed(ctx), sessions = [];
  for (let i = 0; i < 3; i++) sessions.push(await login(ctx, owner));
  const actor = sessions[0], other = await login(ctx, await seed(ctx));
  await ctx.database.query("UPDATE public.sessions SET created_at='2026-01-01T00:00:00.123456Z' WHERE user_id=$1", [owner.id]);
  let cursor, ids = [];
  do {
    const response = await list(ctx, actor, '?limit=1' + (cursor ? '&cursor=' + cursor : ''));
    assert.equal(response.statusCode, 200, response.body);
    const body = response.json(); assert.equal(body.data.length, 1);
    const row = body.data[0]; assert.deepEqual(Object.keys(row).sort(), ['created_at', 'current_session', 'expires_at', 'id']);
    assert.equal(row.current_session, row.id === sid(actor)); ids.push(row.id); cursor = body.meta.next_cursor;
  } while (cursor);
  assert.deepEqual(ids, sessions.map(sid).sort().reverse());
  assert.equal((await list(ctx, other)).json().data.length, 1);
  assert.equal((await list(ctx, actor, '?cursor=' + encodeSessionCursor(sid(other)))).statusCode, 400);
  assert.equal((await list(ctx, actor, '?cursor=' + encodeSessionCursor(randomUUID()))).statusCode, 400);
  const oldCursor = encodeSessionCursor(ids[0]);
  const target = sessions.find(s => sid(s) === ids[0]), revoker = sessions.find(s => sid(s) !== ids[0]);
  assert.equal((await remove(ctx, revoker, sid(target))).statusCode, 204);
  assert.equal((await list(ctx, revoker, '?cursor=' + oldCursor)).statusCode, 200);
  assert.equal((await events(ctx, actor, 'auth.session_created')).length, 3);
}

async function revocation(ctx) {
  const actor = await login(ctx, await seed(ctx)), target = await login(ctx, actor), other = await login(ctx, await seed(ctx));
  const g = await grant(ctx, target), p = await begin(ctx, target);
  const results = await Promise.all([remove(ctx, actor, sid(target)), remove(ctx, actor, sid(target))]);
  assert.deepEqual(results.map(r => r.statusCode), [204, 204]);
  assert.equal(results[0].headers['set-cookie'], undefined);
  assert.equal((await me(ctx, actor)).statusCode, 200); assert.equal((await me(ctx, other)).statusCode, 200);
  assert.equal((await me(ctx, target)).statusCode, 401); assert.equal((await refresh(ctx, target)).statusCode, 401);
  assert.equal((await change(ctx, target, g)).statusCode, 401);
  assert.ok((await ctx.database.query('SELECT consumed_at FROM public.reauth_challenges WHERE id=$1', [p.challenge_id])).rows[0].consumed_at);
  assert.ok((await ctx.database.query('SELECT revoked_at FROM public.reauth_grants WHERE user_id=$1', [actor.id])).rows[0].revoked_at);
  assert.equal((await events(ctx, actor, 'auth.session_revoked')).length, 1);
  assert.equal((await notices(ctx, actor, 'session_revoked')).length, 1);
  assert.equal((await remove(ctx, actor, sid(other))).statusCode, 404);
  assert.equal((await remove(ctx, actor, randomUUID())).statusCode, 404);
  ctx.revokedOwner = actor;
}

async function selfAndRoles(ctx) {
  for (const role of ['customer', 'staff', 'admin']) {
    const actor = await login(ctx, await seed(ctx, role, role !== 'customer')), other = await login(ctx, await seed(ctx));
    assert.equal((await list(ctx, actor)).json().data[0].current_session, true);
    assert.equal((await remove(ctx, actor, sid(other))).statusCode, 404);
    const result = await remove(ctx, actor, sid(actor).toUpperCase());
    assert.equal(result.statusCode, 204); assert.match(result.headers['set-cookie'], /Max-Age=0/);
    assert.equal((await list(ctx, actor)).statusCode, 401); assert.equal((await refresh(ctx, actor)).statusCode, 401);
    assert.equal((await remove(ctx, actor, sid(actor))).statusCode, 401);
    assert.equal((await me(ctx, other)).statusCode, 200);
    assert.equal((await events(ctx, actor, 'auth.session_created'))[0].safe_metadata.method, role === 'customer' ? 'password' : 'webauthn');
  }
}

async function logoutAndReplay(ctx) {
  const actor = await login(ctx, await seed(ctx)), second = await login(ctx, actor), other = await login(ctx, await seed(ctx));
  assert.equal((await auth(ctx, 'logout-all', {}, actor.token)).statusCode, 204);
  for (const user of [actor, second]) assert.equal((await refresh(ctx, user)).statusCode, 401);
  assert.equal((await me(ctx, other)).statusCode, 200);
  assert.equal((await events(ctx, actor, 'auth.sessions_revoked'))[0].safe_metadata.count, 2);
  assert.equal((await notices(ctx, actor, 'sessions_revoked')).length, 1);
  const plain = await login(ctx, await seed(ctx));
  for (let i = 0; i < 2; i++) assert.equal((await auth(ctx, 'logout', {}, undefined, { cookie: plain.cookie })).statusCode, 204);
  assert.equal((await events(ctx, plain, 'auth.session_revoked')).length, 1);
  assert.equal((await notices(ctx, plain, 'session_revoked')).length, 0);
  const replay = await login(ctx, await seed(ctx));
  assert.equal((await refresh(ctx, replay)).statusCode, 200);
  for (let i = 0; i < 2; i++) assert.equal((await refresh(ctx, replay)).statusCode, 401);
  const audit = await events(ctx, replay, 'auth.session_revoked');
  assert.equal(audit.length, 1); assert.equal(audit[0].safe_metadata.reason, 'refresh_replay');
  assert.equal((await notices(ctx, replay, 'refresh_replay')).length, 1);
}

async function rollback(ctx) {
  for (const table of ['audit_logs', 'outbox_jobs']) {
    const actor = await login(ctx, await seed(ctx)), target = await login(ctx, actor), g = await grant(ctx, target);
    await fault(ctx, table, async () => {
      assert.equal((await remove(ctx, actor, sid(target))).statusCode, 503);
      assert.equal((await me(ctx, target)).statusCode, 200);
      assert.equal((await ctx.database.query('SELECT revoked_at FROM public.reauth_grants WHERE user_id=$1', [target.id])).rows[0].revoked_at, null);
      assert.equal((await notices(ctx, actor, 'session_revoked')).length, 0);
    });
    assert.equal((await change(ctx, target, g)).statusCode, 204);
    const all = await login(ctx, await seed(ctx));
    await fault(ctx, table, async () => {
      assert.equal((await auth(ctx, 'logout-all', {}, all.token)).statusCode, 503);
      assert.equal((await me(ctx, all)).statusCode, 200);
    });
    assert.equal((await auth(ctx, 'logout-all', {}, all.token)).statusCode, 204);
    const replay = await login(ctx, await seed(ctx));
    assert.equal((await refresh(ctx, replay)).statusCode, 200);
    await fault(ctx, table, async () => {
      assert.equal((await refresh(ctx, replay)).statusCode, 503);
      assert.equal((await me(ctx, replay)).statusCode, 200);
      assert.equal((await notices(ctx, replay, 'refresh_replay')).length, 0);
    });
    assert.equal((await refresh(ctx, replay)).statusCode, 401);
    assert.equal((await notices(ctx, replay, 'refresh_replay')).length, 1);
  }
}

async function loginRollback(ctx) {
  for (const mfa of [false, true]) {
    const user = await seed(ctx, 'customer', mfa);
    await fault(ctx, 'audit_logs', async () => {
      let response = await auth(ctx, 'login', { email: user.email, password });
      if (mfa) {
        assert.equal(response.statusCode, 202);
        const p = response.json().data;
        response = await auth(ctx, 'mfa/login-verifications', { challenge_id: p.challenge_id, login_token: p.login_token,
          response: user.key.assertion(p.public_key.challenge) });
        assert.equal((await ctx.database.query('SELECT sign_count FROM public.webauthn_credentials WHERE user_id=$1', [user.id])).rows[0].sign_count, '0');
      }
      assert.ok([500, 503].includes(response.statusCode)); assert.equal(response.headers['set-cookie'], undefined);
      assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1', [user.id])).rows[0].n, 0);
    });
    assert.ok((await login(ctx, user)).token);
  }
}

async function notificationDelivery(ctx) {
  const owner = ctx.revokedOwner;
  await ctx.database.query("UPDATE public.users SET status='suspended' WHERE id=$1", [owner.id]);
  for (const purpose of ['session_revoked', 'sessions_revoked', 'refresh_replay']) {
    const row = (await ctx.database.query(`SELECT i.*,o.id AS job_id FROM public.email_delivery_intents i JOIN public.outbox_jobs o ON o.aggregate_id=i.id
      WHERE i.purpose=$1 ORDER BY i.created_at LIMIT 1`, [purpose])).rows[0];
    await ctx.database.query("UPDATE public.users SET status='suspended' WHERE id=$1", [row.user_id]);
    assert.ok(row.payload_ciphertext); assert.equal(row.auth_token_id, null);
    assert.ok(!row.payload_ciphertext.includes(password));
    let sent = 0;
    const gateway = { send: async message => {
      for (const value of [password, ctx.encoded, owner.token, owner.email]) assert.ok(!message.text.includes(value));
      sent++; return { status: 'accepted' };
    } };
    await deliverEmail(ctx.database, row.job_id, ctx.email, gateway); await deliverEmail(ctx.database, row.job_id, ctx.email, gateway);
    assert.equal(sent, 1);
  }
}

async function boundaries(ctx) {
  const user = await login(ctx, await seed(ctx));
  assert.equal((await ctx.app.inject('/api/v1/me/sessions')).statusCode, 401);
  assert.equal((await ctx.app.inject({ url: '/api/v1/me/sessions', headers: { cookie: user.cookie } })).statusCode, 401);
  for (const query of ['?limit=0', '?limit=101', '?limit=01', '?cursor=bad', '?user_id=' + user.id]) assert.equal((await list(ctx, user, query)).statusCode, 400);
  for (const headers of [{ 'x-csrf-protection': '' }, { origin: 'https://evil.example' }]) assert.equal((await remove(ctx, user, sid(user), headers)).statusCode, 403);
  assert.equal((await remove(ctx, user, 'bad-id')).statusCode, 400);
  assert.equal((await ctx.app.inject({ method: 'DELETE', url: '/api/v1/me/sessions/' + sid(user),
    headers: { authorization: `Bearer ${user.token}`, origin: 'http://localhost:5173', 'x-csrf-protection': '1' }, payload: { user_id: user.id } })).statusCode, 400);
  const app = buildApp({ config: { ...ctx.config, auth: ctx.settings }, database: { ...ctx.database, close: async () => {} },
    logger: false, rateStore: { consume: async () => { throw new Error('offline'); } } });
  try { assert.equal((await remove({ ...ctx, app }, user, sid(user))).statusCode, 503); } finally { await app.close(); }
  assert.equal((await me(ctx, user)).statusCode, 200);
  const disabled = buildApp({ config: { ...ctx.config, auth: ctx.settings, email: { enabled: false } },
    database: { ...ctx.database, close: async () => {} }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  try { assert.equal((await remove({ ...ctx, app: disabled }, user, sid(user))).statusCode, 204); } finally { await disabled.close(); }
  assert.equal((await events(ctx, user, 'auth.session_revoked'))[0].safe_metadata.notification_status, 'disabled');
  assert.equal((await notices(ctx, user, 'session_revoked')).length, 0);
}

async function databasePolicy(ctx) {
  const actor = await login(ctx, await seed(ctx)), target = await login(ctx, actor);
  await ctx.database.query(`INSERT INTO public.sessions(id,user_id,auth_role,created_at,expires_at) VALUES
    ($1,$2,'customer',clock_timestamp()-interval '8 days',clock_timestamp()-interval '1 day'),
    ($3,$2,'staff',clock_timestamp(),clock_timestamp()+interval '1 day')`, [randomUUID(), actor.id, randomUUID()]);
  assert.equal((await list(ctx, actor)).json().data.length, 2);
  const p = (await auth(ctx, 'mfa/registration-options', { password }, target.token)).json().data;
  await ctx.database.query('UPDATE public.sessions SET revoked_at=clock_timestamp() WHERE id=$1', [sid(target)]);
  assert.ok((await ctx.database.query('SELECT consumed_at FROM public.mfa_challenges WHERE id=$1', [p.challenge_id])).rows[0].consumed_at);
  const tokens = (await ctx.database.query('SELECT revoked_at FROM public.refresh_tokens WHERE session_id=$1', [sid(target)])).rows;
  assert.ok(tokens.length); assert.ok(tokens.every(t => t.revoked_at));
  await assert.rejects(ctx.database.query('UPDATE public.sessions SET revoked_at=NULL WHERE id=$1', [sid(target)]));
  assert.equal((await list(ctx, actor)).json().data.length, 1);
  const audits = JSON.stringify((await ctx.database.query('SELECT safe_metadata FROM public.audit_logs')).rows);
  for (const value of [actor.token, actor.cookie, password, ctx.encoded, actor.email]) assert.ok(!audits.includes(value));
  const staff = await login(ctx, await seed(ctx, 'staff', true)), customer = await seed(ctx, 'customer', true);
  const supportProof = await resetOptions(ctx, staff, customer);
  await ctx.database.query('UPDATE public.sessions SET revoked_at=clock_timestamp() WHERE id=$1', [sid(staff)]);
  assert.ok((await ctx.database.query('SELECT consumed_at FROM public.mfa_support_challenges WHERE id=$1', [supportProof.challenge_id])).rows[0].consumed_at);
}

async function resetToken(ctx, user) {
  assert.equal((await auth(ctx, 'password-reset-requests', { email: user.email })).statusCode, 202);
  const job = (await ctx.database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON o.aggregate_id=i.id
    WHERE i.user_id=$1 AND i.purpose='reset_password' ORDER BY i.created_at DESC LIMIT 1`, [user.id])).rows[0];
  let token;
  await deliverEmail(ctx.database, job.id, ctx.email, { send: async message => {
    token = message.text.split('#token=')[1]; return { status: 'accepted' };
  } });
  assert.ok(token); return token;
}

async function resetNotifications(ctx) {
  const user = await login(ctx, await seed(ctx)), other = await login(ctx, user);
  assert.equal((await remove(ctx, user, sid(other))).statusCode, 204);
  const before = (await notices(ctx, user, 'session_revoked'))[0];
  const token = await resetToken(ctx, user);
  const newPassword = 'a new reset password after security notification';
  assert.equal((await auth(ctx, 'password-resets', { token, password: newPassword })).statusCode, 204);
  assert.equal((await me(ctx, user)).statusCode, 401);
  assert.equal((await notices(ctx, user, 'session_revoked'))[0].status, before.status);
  assert.equal((await notices(ctx, user, 'password_changed')).length, 1);
  assert.equal((await events(ctx, user, 'auth.password_reset')).length, 1);
  assert.equal((await auth(ctx, 'password-resets', { token, password: newPassword })).statusCode, 400);
  for (const table of ['audit_logs', 'outbox_jobs']) {
    const actor = await login(ctx, await seed(ctx)), proof = await resetToken(ctx, actor);
    await fault(ctx, table, async () => {
      assert.equal((await auth(ctx, 'password-resets', { token: proof, password: newPassword })).statusCode, 503);
      assert.equal((await me(ctx, actor)).statusCode, 200);
      assert.equal((await notices(ctx, actor, 'password_changed')).length, 0);
      assert.equal((await ctx.database.query('SELECT password_hash FROM public.users WHERE id=$1', [actor.id])).rows[0].password_hash, ctx.encoded);
    });
    assert.equal((await auth(ctx, 'password-resets', { token: proof, password: newPassword })).statusCode, 204);
  }
}

async function refreshRace(ctx) {
  const actor = await login(ctx, await seed(ctx)), target = await login(ctx, actor);
  const responses = await Promise.all([refresh(ctx, target), remove(ctx, actor, sid(target))]);
  assert.equal(responses[1].statusCode, 204);
  assert.ok([200, 401].includes(responses[0].statusCode));
  assert.equal((await me(ctx, target)).statusCode, 401);
  if (responses[0].statusCode === 200) {
    assert.equal((await refresh(ctx, { ...target, cookie: responses[0].headers['set-cookie'].split(';')[0] })).statusCode, 401);
  }
  assert.equal((await me(ctx, actor)).statusCode, 200);
  assert.equal((await events(ctx, actor, 'auth.session_revoked')).length, 1);
}

test('owner session management audit and security notifications stay atomic and private', { timeout: 120000 }, async t => {
  const ctx = await setupFixture(t);
  await t.test('owner-only keyset pagination preserves exact timestamp ties and hides all credential data', () => pagination(ctx));
  await t.test('concurrent revoke affects one family and one notice; other users and actor remain active', () => revocation(ctx));
  await t.test('self revoke clears cookie and all roles remain bound to owner', () => selfAndRoles(ctx));
  await t.test('logout all single logout and refresh replay produce bounded audit and notifications', () => logoutAndReplay(ctx));
  await t.test('audit and outbox errors roll back revoke logout-all and replay including grants', () => rollback(ctx));
  await t.test('password and WebAuthn login never issue a session without its audit', () => loginRollback(ctx));
  await t.test('encrypted security notices deliver once and survive suspension without secrets', () => notificationDelivery(ctx));
  await t.test('validation CSRF Redis failure and explicit disabled email policy', () => boundaries(ctx));
  await t.test('SQL revocation cannot revive sessions and invalidates refresh and enrollment proof', () => databasePolicy(ctx));
  await t.test('password reset audits and notifies atomically without expiring prior security notices', () => resetNotifications(ctx));
  await t.test('refresh racing with owner revoke cannot leave a surviving family', () => refreshRace(ctx));
});
