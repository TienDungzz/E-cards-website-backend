import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setupFixture, seed, login, auth, post, password, origin } from '../helpers/mfa-setup.mjs';
import { begin, verify, grant, intent, change, me, addExistingKey, credentialOptions, finish, revoke, nextPassword } from '../helpers/reauth.mjs';
import { virtualPasskey } from '../helpers/virtual-passkey.mjs';
import { buildApp } from '../../dist/app.js';
import { deliverEmail } from '../../dist/services/email.js';

async function passwordChange(ctx) {
  const user = await login(ctx, await seed(ctx)), otherSession = await login(ctx, user);
  const g = await grant(ctx, user);
  const results = await Promise.all([change(ctx, user, g), change(ctx, user, g)]);
  assert.equal(results.filter(r => r.statusCode === 204).length, 1, results.map(r => r.body).join('\n'));
  assert.ok(results.some(r => [401, 403].includes(r.statusCode)));
  assert.match(results.find(r => r.statusCode === 204).headers['set-cookie'], /Max-Age=0/);
  for (const session of [user, otherSession]) {
    assert.equal((await me(ctx, session)).statusCode, 401);
    assert.equal((await auth(ctx, 'refresh', {}, undefined, { cookie: session.cookie })).statusCode, 401);
  }
  assert.equal((await auth(ctx, 'login', { email: user.email, password })).statusCode, 401);
  assert.equal((await auth(ctx, 'login', { email: user.email, password: nextPassword })).statusCode, 200);
  const row = (await ctx.database.query('SELECT mfa_enabled FROM public.users WHERE id=$1', [user.id])).rows[0];
  assert.equal(row.mfa_enabled, false);
  assert.equal((await ctx.database.query("SELECT count(*)::int AS n FROM public.audit_logs WHERE actor_user_id=$1 AND action='auth.password_changed'", [user.id])).rows[0].n, 1);
  const stored = JSON.stringify((await ctx.database.query('SELECT * FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows);
  for (const value of [g.reauth_token, password, nextPassword, user.token]) assert.equal(stored.includes(value), false);
  ctx.changed = user;
}

async function payloadScope(ctx) {
  const user = await login(ctx, await seed(ctx)), g = await grant(ctx, user);
  for (const [extra, headers] of [[{ password: nextPassword + ' ' }, {}], [{ version: '999' }, {}], [{}, { 'x-reauth-token': 'A'.repeat(43) }],
    [{}, { origin: 'http://127.0.0.1:5173' }], [{}, { 'x-csrf-protection': '' }]]) {
    assert.equal((await change(ctx, user, g, extra, headers)).statusCode, 403);
  }
  const other = await login(ctx, await seed(ctx)), second = await login(ctx, user);
  for (const wrong of [other, second]) assert.equal((await change(ctx, wrong, g)).statusCode, 403);
  assert.equal((await post(ctx, '/api/v1/me/mfa/credentials/registration-options', { label: 'Backup passkey', version: g.resource_version }, user.token,
    { 'x-reauth-token': g.reauth_token })).statusCode, 403);
  assert.equal((await ctx.database.query('SELECT consumed_at FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0].consumed_at, null);
  assert.equal((await change(ctx, user, g)).statusCode, 204);
}

async function proofLimits(ctx) {
  const user = await login(ctx, await seed(ctx)), p = await begin(ctx, user);
  for (let n = 0; n < 5; n++) assert.equal((await verify(ctx, user, p, { password: 'wrong password' })).statusCode, 401);
  assert.equal((await verify(ctx, user, p)).statusCode, 401);
  const row = (await ctx.database.query('SELECT attempts,consumed_at FROM public.reauth_challenges WHERE id=$1', [p.challenge_id])).rows[0];
  assert.equal(row.attempts, 5); assert.ok(row.consumed_at);
  const previous = await begin(ctx, user), current = await begin(ctx, user);
  assert.equal((await verify(ctx, user, previous)).statusCode, 401);
  const results = await Promise.all([verify(ctx, user, current), verify(ctx, user, current)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 401]);
  const old = results.find(r => r.statusCode === 200).json().data;
  const replacement = await grant(ctx, user);
  assert.equal((await change(ctx, user, old)).statusCode, 403);
  await ctx.database.query("UPDATE public.reauth_grants SET expires_at=created_at+interval '1 microsecond' WHERE user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL", [user.id]);
  assert.equal((await change(ctx, user, replacement)).statusCode, 403);
  const expired = await begin(ctx, user);
  await ctx.database.query("UPDATE public.reauth_challenges SET expires_at=created_at+interval '1 microsecond' WHERE id=$1", [expired.challenge_id]);
  assert.equal((await verify(ctx, user, expired)).statusCode, 401);
}

async function webauthnProof(ctx) {
  for (const role of ['customer', 'staff', 'admin']) {
    const user = await login(ctx, await seed(ctx, role, true)), p = await begin(ctx, user);
    assert.equal(p.method, 'webauthn');
    assert.equal((await auth(ctx, 'reauth/verifications', { challenge_id: p.challenge_id, challenge_token: p.challenge_token, password }, user.token)).statusCode, 401);
    for (const options of [{ uv: false }, { origin: 'https://evil.example' }, { rpId: 'evil.example' }]) {
      assert.equal((await verify(ctx, user, p, { response: user.key.assertion(p.public_key.challenge, { counter: ++user.counter, ...options }) })).statusCode, 401);
    }
    const ok = await verify(ctx, user, p);
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal((await change(ctx, user, ok.json().data)).statusCode, 204);
    assert.equal((await ctx.database.query('SELECT mfa_enabled FROM public.users WHERE id=$1', [user.id])).rows[0].mfa_enabled, true);
  }
}

async function addCredential(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), key = virtualPasskey();
  const g = await grant(ctx, user, intent(user, 'mfa.credentials.add', { label: ' Backup passkey ' }));
  const pending = await credentialOptions(ctx, user, g);
  assert.equal((await ctx.database.query('SELECT consumed_at FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0].consumed_at, null);
  const response = key.registration(pending.public_key.challenge);
  const results = await Promise.all([finish(ctx, user, g, pending, response), finish(ctx, user, g, pending, response)]);
  assert.equal(results.filter(r => r.statusCode === 201).length, 1, results.map(r => r.body).join('\n'));
  assert.ok(results.some(r => [401, 403].includes(r.statusCode)));
  assert.equal((await me(ctx, user)).statusCode, 401);
  const fresh = await login(ctx, { ...user, key, counter: 0 });
  const listed = await ctx.app.inject({ url: '/api/v1/me/mfa/credentials', headers: { authorization: `Bearer ${fresh.token}` } });
  assert.equal(listed.statusCode, 200, listed.body);
  const data = listed.json().data;
  assert.equal(data.credentials.length, 2);
  assert.equal(data.credentials.filter(c => c.current_session).length, 1);
  assert.ok(data.credentials.some(c => c.label === 'Backup passkey'));
  for (const c of data.credentials) assert.deepEqual(Object.keys(c).sort(), ['created_at', 'current_session', 'id', 'label', 'last_used_at']);
  assert.equal(listed.body.includes(key.id), false);
  const other = await login(ctx, await seed(ctx));
  const own = await ctx.app.inject({ url: '/api/v1/me/mfa/credentials', headers: { authorization: `Bearer ${other.token}` } });
  assert.equal(own.json().data.credentials.length, 0);
}

async function revokeCredential(ctx) {
  for (const role of ['customer', 'staff', 'admin']) {
    const user = await login(ctx, await seed(ctx, role, true)), backup = await addExistingKey(ctx, user);
    const original = (await ctx.database.query('SELECT id FROM public.webauthn_credentials WHERE credential_id=$1', [user.key.id])).rows[0].id;
    const g = await grant(ctx, user, intent(user, 'mfa.credentials.revoke', {}, original));
    assert.equal((await revoke(ctx, user, g, backup.id)).statusCode, 403);
    assert.equal((await revoke(ctx, user, g, original)).statusCode, 204);
    assert.equal((await me(ctx, user)).statusCode, 401);
    const fresh = await login(ctx, { ...user, key: backup.key, counter: 0 });
    const denied = await auth(ctx, 'reauth/options', intent(user, 'mfa.credentials.revoke', {}, backup.id), fresh.token);
    assert.equal(denied.statusCode, 403); assert.equal(denied.json().error.code, 'LAST_MFA_CREDENTIAL');
    const state = (await ctx.database.query('SELECT mfa_enabled FROM public.users WHERE id=$1', [user.id])).rows[0];
    assert.equal(state.mfa_enabled, true);
  }
}

async function enrollmentLimits(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), key = virtualPasskey();
  const g = await grant(ctx, user, intent(user, 'mfa.credentials.add', { label: 'Backup passkey' }));
  let p;
  for (let n = 0; n < 5; n++) {
    p = await credentialOptions(ctx, user, g);
    assert.equal((await finish(ctx, user, g, p, key.registration(p.public_key.challenge, { uv: false }))).statusCode, 401);
  }
  assert.equal((await finish(ctx, user, g, p, key.registration(p.public_key.challenge))).statusCode, 403);
  const row = (await ctx.database.query('SELECT attempts,revoked_at FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0];
  assert.equal(row.attempts, 5); assert.ok(row.revoked_at);
  const fresh = await grant(ctx, user, intent(user, 'mfa.credentials.add', { label: 'Backup passkey' }));
  p = await credentialOptions(ctx, user, fresh);
  assert.equal((await finish(ctx, user, fresh, p, user.key.registration(p.public_key.challenge))).statusCode, 401);
  assert.equal((await finish(ctx, user, fresh, p, key.registration(p.public_key.challenge))).statusCode, 201);
}

async function invalidation(ctx) {
  for (const mutation of ['password_hash=password_hash||\'changed\'', "email='changed-'||email", "status='suspended'", "role='staff'", 'mfa_version=mfa_version+1']) {
    const user = await login(ctx, await seed(ctx)), g = await grant(ctx, user), p = await begin(ctx, user);
    await ctx.database.query(`UPDATE public.users SET ${mutation} WHERE id=$1`, [user.id]);
    assert.equal((await change(ctx, user, g)).statusCode, 401);
    assert.equal((await verify(ctx, user, p)).statusCode, 401);
    assert.ok((await ctx.database.query('SELECT revoked_at FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0].revoked_at);
  }
  const user = await login(ctx, await seed(ctx, 'customer', true)), g = await grant(ctx, user);
  await ctx.database.query('UPDATE public.webauthn_credentials SET revoked_at=clock_timestamp() WHERE user_id=$1', [user.id]);
  assert.equal((await change(ctx, user, g)).statusCode, 401);
  const plain = await login(ctx, await seed(ctx)), plainGrant = await grant(ctx, plain);
  assert.equal((await auth(ctx, 'logout', {}, plain.token, { cookie: plain.cookie })).statusCode, 204);
  assert.ok((await ctx.database.query('SELECT revoked_at FROM public.reauth_grants WHERE user_id=$1', [plain.id])).rows[0].revoked_at);
  assert.equal((await change(ctx, plain, plainGrant)).statusCode, 401);
}

async function rollback(ctx) {
  const user = await login(ctx, await seed(ctx)), g = await grant(ctx, user);
  for (const table of ['audit_logs', 'outbox_jobs']) {
    await ctx.database.query(`CREATE FUNCTION public.fail_reauth_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated failure'; END; $$;
      CREATE TRIGGER fail_reauth_test BEFORE INSERT ON public.${table} FOR EACH ROW EXECUTE FUNCTION public.fail_reauth_test()`);
    try {
      assert.equal((await change(ctx, user, g)).statusCode, 500);
      assert.equal((await me(ctx, user)).statusCode, 200);
      assert.equal((await ctx.database.query('SELECT consumed_at FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0].consumed_at, null);
      assert.equal((await ctx.database.query('SELECT password_hash FROM public.users WHERE id=$1', [user.id])).rows[0].password_hash, ctx.encoded);
      assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.email_delivery_intents WHERE user_id=$1', [user.id])).rows[0].n, 0);
    } finally { await ctx.database.query(`DROP TRIGGER fail_reauth_test ON public.${table}; DROP FUNCTION public.fail_reauth_test()`); }
  }
  assert.equal((await change(ctx, user, g)).statusCode, 204);
}

async function databaseGuards(ctx) {
  const user = await login(ctx, await seed(ctx)), g = await grant(ctx, user);
  const p = await begin(ctx, user, intent(user, 'account.password.change', { password: nextPassword + '-different' }));
  for (const table of ['reauth_challenges', 'reauth_grants']) {
    for (const alteration of ["action='mfa.credentials.add'", "payload_hash=repeat('a',64)", "expires_at=expires_at+interval '1 minute'", 'attempts=-1']) {
      await assert.rejects(ctx.database.query(`UPDATE public.${table} SET ${alteration} WHERE user_id=$1`, [user.id]));
    }
    await assert.rejects(ctx.database.query(`DELETE FROM public.${table} WHERE user_id=$1`, [user.id]));
  }
  await assert.rejects(ctx.database.query(`INSERT INTO public.reauth_grants(id,user_id,session_id,source_challenge_id,identity_version,verified_method,
    action,resource_id,payload_hash,binding_key_id,token_hash,expected_origin,expires_at,revoked_at)
    SELECT $1,user_id,session_id,$2,identity_version,verified_method,action,resource_id,payload_hash,binding_key_id,$3,expected_origin,expires_at,clock_timestamp()
    FROM public.reauth_grants WHERE user_id=$4`, [randomUUID(), p.challenge_id, randomBytes(32).toString('hex'), user.id]), { code: '23503' });
  assert.equal((await change(ctx, user, g)).statusCode, 204);
  await assert.rejects(ctx.database.query('UPDATE public.reauth_grants SET consumed_at=NULL WHERE user_id=$1', [user.id]));
}

async function notifications(ctx) {
  const user = ctx.changed;
  await ctx.database.query("UPDATE public.users SET status='suspended' WHERE id=$1", [user.id]);
  const jobs = (await ctx.database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    WHERE i.user_id=$1 AND i.purpose='password_changed'`, [user.id])).rows;
  assert.equal(jobs.length, 1);
  let sent = 0;
  const gateway = { send: async message => {
    assert.match(message.text, /password was changed/);
    for (const value of [password, nextPassword, user.token, user.email]) assert.equal(message.text.includes(value), false);
    sent++; return { status: 'accepted' };
  } };
  await deliverEmail(ctx.database, jobs[0].id, ctx.email, gateway);
  await deliverEmail(ctx.database, jobs[0].id, ctx.email, gateway);
  assert.equal(sent, 1);
  const revoked = (await ctx.database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    WHERE i.purpose='mfa_credential_revoked' ORDER BY o.created_at LIMIT 1`)).rows[0];
  assert.ok(revoked);
  await deliverEmail(ctx.database, revoked.id, ctx.email, { send: async message => {
    assert.match(message.text, /passkey was revoked/); assert.equal(message.text.includes(password), false); return { status: 'accepted' };
  } });
  const audits = JSON.stringify((await ctx.database.query('SELECT safe_metadata FROM public.audit_logs')).rows);
  for (const value of [password, nextPassword, ctx.encoded]) assert.equal(audits.includes(value), false);
}

async function unavailable(ctx) {
  const user = await login(ctx, await seed(ctx)), g = await grant(ctx, user), p = await begin(ctx, user);
  for (const [config, rateStore, code] of [[{ reauthBindingSecret: undefined }, { consume: async () => ({ allowed: true }) }, 503],
    [{ reauthBindingSecret: randomBytes(32).toString('hex') }, { consume: async () => ({ allowed: true }) }, 403],
    [{}, { consume: async () => { throw new Error('offline'); } }, 503]]) {
    const app = buildApp({ config: { ...ctx.config, auth: ctx.settings, email: ctx.email, ...config },
      database: { ...ctx.database, close: async () => {} }, logger: false, rateStore });
    try {
      assert.equal((await change({ ...ctx, app }, user, g)).statusCode, code);
      if (code === 403) assert.equal((await verify({ ...ctx, app }, user, p)).statusCode, 401);
    } finally { await app.close(); }
  }
  assert.equal((await change(ctx, user, g)).statusCode, 204);
  const app = buildApp({ config: { ...ctx.config, auth: ctx.settings, email: { enabled: false } },
    database: { ...ctx.database, close: async () => {} }, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  try {
    const isolated = { ...ctx, app }, target = await login(isolated, await seed(ctx)), proof = await grant(isolated, target);
    assert.equal((await change(isolated, target, proof)).statusCode, 204);
    const metadata = (await ctx.database.query("SELECT safe_metadata FROM public.audit_logs WHERE actor_user_id=$1 AND action='auth.password_changed'", [target.id])).rows[0];
    assert.equal(metadata.safe_metadata.notification_status, 'disabled');
    assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.email_delivery_intents WHERE user_id=$1', [target.id])).rows[0].n, 0);
  } finally { await app.close(); }
}

async function boundary(ctx) {
  const user = await login(ctx, await seed(ctx));
  assert.equal((await auth(ctx, 'reauth/options', intent(user))).statusCode, 401);
  assert.equal((await auth(ctx, 'reauth/options', { ...intent(user), action: 'billing.refund' }, user.token)).statusCode, 400);
  assert.equal((await auth(ctx, 'reauth/options', { ...intent(user), method: 'password' }, user.token)).statusCode, 400);
  assert.equal((await auth(ctx, 'reauth/options', intent(user, 'mfa.credentials.add', { label: 'Backup' }), user.token)).statusCode, 403);
  assert.equal((await auth(ctx, 'reauth/options', intent(user, 'account.password.change', { password: nextPassword }, randomUUID()), user.token)).statusCode, 403);
  const p = await begin(ctx, user), other = await login(ctx, user);
  assert.equal((await verify(ctx, other, p)).statusCode, 401);
  assert.equal((await verify(ctx, user, { ...p, challenge_token: 'A'.repeat(43) })).statusCode, 401);
  const preflight = await ctx.app.inject({ method: 'OPTIONS', url: '/api/v1/me/mfa/credentials/' + randomUUID(), headers: {
    origin, 'access-control-request-method': 'DELETE', 'access-control-request-headers': 'authorization,content-type,x-csrf-protection,x-reauth-token'
  } });
  assert.equal(preflight.statusCode, 204, preflight.body);
  assert.match(preflight.headers['access-control-allow-headers'], /X-Reauth-Token/i);
  const g = await grant(ctx, user);
  assert.equal((await change(ctx, user, g)).statusCode, 204);
}

async function freshProofIsolation(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), other = await seed(ctx, 'customer', true);
  const p = await begin(ctx, user);
  const session = (await ctx.database.query('SELECT mfa_verified_at,expires_at FROM public.sessions WHERE user_id=$1', [user.id])).rows[0];
  for (const response of [other.key.assertion(p.public_key.challenge), user.key.assertion('another-challenge', { counter: ++user.counter }),
    user.key.assertion(p.public_key.challenge, { counter: 1 })]) {
    assert.equal((await verify(ctx, user, p, { response })).statusCode, 401);
  }
  assert.equal((await verify(ctx, user, p)).statusCode, 200);
  const after = (await ctx.database.query('SELECT mfa_verified_at,expires_at FROM public.sessions WHERE user_id=$1', [user.id])).rows[0];
  assert.deepEqual(after, session);
  const replacement = await begin(ctx, user);
  await ctx.database.query('DELETE FROM public.refresh_tokens WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=$1)', [user.id]);
  await ctx.database.query("UPDATE public.sessions SET expires_at=clock_timestamp()+interval '1 minute' WHERE user_id=$1", [user.id]);
  assert.equal((await verify(ctx, user, replacement)).statusCode, 200);
  const capped = (await ctx.database.query(`SELECT g.expires_at<=s.expires_at AS capped FROM public.reauth_grants g
    JOIN public.sessions s ON s.id=g.session_id WHERE g.user_id=$1 AND g.revoked_at IS NULL`, [user.id])).rows;
  assert.equal(capped.length, 1); assert.equal(capped[0].capped, true);
}

async function proofAuditRollback(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), p = await begin(ctx, user);
  const response = user.key.assertion(p.public_key.challenge, { counter: ++user.counter });
  await ctx.database.query(`CREATE FUNCTION public.fail_reauth_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated failure'; END; $$;
    CREATE TRIGGER fail_reauth_audit BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.fail_reauth_audit()`);
  try {
    assert.equal((await verify(ctx, user, p, { response })).statusCode, 500);
    const challenge = (await ctx.database.query('SELECT attempts,consumed_at FROM public.reauth_challenges WHERE id=$1', [p.challenge_id])).rows[0];
    assert.equal(challenge.attempts, 0); assert.equal(challenge.consumed_at, null);
    assert.equal((await ctx.database.query('SELECT sign_count FROM public.webauthn_credentials WHERE user_id=$1', [user.id])).rows[0].sign_count, '1');
    assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0].n, 0);
  } finally { await ctx.database.query('DROP TRIGGER fail_reauth_audit ON public.audit_logs; DROP FUNCTION public.fail_reauth_audit()'); }
  assert.equal((await verify(ctx, user, p, { response })).statusCode, 200);
}

async function keyMutationRollback(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), key = virtualPasskey();
  const g = await grant(ctx, user, intent(user, 'mfa.credentials.add', { label: 'Backup passkey' }));
  const pending = await credentialOptions(ctx, user, g), response = key.registration(pending.public_key.challenge);
  await ctx.database.query(`CREATE FUNCTION public.fail_key_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated failure'; END; $$;
    CREATE TRIGGER fail_key_outbox BEFORE INSERT ON public.outbox_jobs FOR EACH ROW EXECUTE FUNCTION public.fail_key_outbox()`);
  try {
    assert.equal((await finish(ctx, user, g, pending, response)).statusCode, 500);
    assert.equal((await me(ctx, user)).statusCode, 200);
    assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.webauthn_credentials WHERE user_id=$1', [user.id])).rows[0].n, 1);
    const row = (await ctx.database.query('SELECT consumed_at,attempts FROM public.reauth_grants WHERE user_id=$1', [user.id])).rows[0];
    assert.equal(row.consumed_at, null); assert.equal(row.attempts, 0);
  } finally { await ctx.database.query('DROP TRIGGER fail_key_outbox ON public.outbox_jobs; DROP FUNCTION public.fail_key_outbox()'); }
  const result = await finish(ctx, user, g, pending, response);
  assert.equal(result.statusCode, 201, result.body);
  const fresh = await login(ctx, user), id = result.json().data.credential.id;
  const revokeGrant = await grant(ctx, fresh, intent(fresh, 'mfa.credentials.revoke', {}, id));
  await ctx.database.query(`CREATE FUNCTION public.fail_key_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated failure'; END; $$;
    CREATE TRIGGER fail_key_audit BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.fail_key_audit()`);
  try {
    assert.equal((await revoke(ctx, fresh, revokeGrant, id)).statusCode, 500);
    assert.equal((await me(ctx, fresh)).statusCode, 200);
    assert.equal((await ctx.database.query('SELECT revoked_at FROM public.webauthn_credentials WHERE id=$1', [id])).rows[0].revoked_at, null);
  } finally { await ctx.database.query('DROP TRIGGER fail_key_audit ON public.audit_logs; DROP FUNCTION public.fail_key_audit()'); }
  assert.equal((await revoke(ctx, fresh, revokeGrant, id)).statusCode, 204);
}

async function enrollmentScope(ctx) {
  const user = await login(ctx, await seed(ctx, 'customer', true)), key = virtualPasskey();
  const g = await grant(ctx, user, intent(user, 'mfa.credentials.add', { label: 'Backup passkey' }));
  const first = await credentialOptions(ctx, user, g), p = await credentialOptions(ctx, user, g);
  assert.equal((await finish(ctx, user, g, first, key.registration(first.public_key.challenge))).statusCode, 401);
  const second = await login(ctx, user);
  assert.equal((await finish(ctx, second, g, p, key.registration(p.public_key.challenge))).statusCode, 401);
  assert.equal((await finish(ctx, user, g, { ...p, enrollment_token: 'A'.repeat(43) }, key.registration(p.public_key.challenge))).statusCode, 401);
  assert.ok([401, 403].includes((await auth(ctx, 'mfa/registration-verifications', { challenge_id: p.challenge_id, enrollment_token: p.enrollment_token,
    response: key.registration(p.public_key.challenge) }, user.token)).statusCode));
  for (const options of [{ origin: 'https://evil.example' }, { rpId: 'evil.example' }]) {
    assert.equal((await finish(ctx, user, g, p, key.registration(p.public_key.challenge, options))).statusCode, 401);
  }
  await ctx.database.query("UPDATE public.reauth_grants SET expires_at=created_at+interval '1 microsecond' WHERE user_id=$1", [user.id]);
  assert.equal((await finish(ctx, user, g, p, key.registration(p.public_key.challenge))).statusCode, 403);
  const capped = await login(ctx, await seed(ctx, 'customer', true));
  for (let i = 0; i < 19; i++) await addExistingKey(ctx, capped);
  const result = await auth(ctx, 'reauth/options', intent(capped, 'mfa.credentials.add', { label: 'overflow' }), capped.token);
  assert.equal(result.statusCode, 403); assert.equal(result.json().error.code, 'MFA_CREDENTIAL_LIMIT');
}

test('one-use reauthentication grants secure passkey management and password changes', { timeout: 120000 }, async t => {
  const ctx = await setupFixture(t);
  await t.test('password mutation is atomic once and revokes every old JWT and refresh session', () => passwordChange(ctx));
  await t.test('payload version action origin CSRF owner and sid mismatches cannot consume a grant', () => payloadScope(ctx));
  await t.test('five proofs, concurrent verification, supersession and expiry fail closed', () => proofLimits(ctx));
  await t.test('all MFA roles require fresh real WebAuthn UV origin RP and counter proof', () => webauthnProof(ctx));
  await t.test('additional passkey requires reauth; concurrent attestation creates once and metadata stays private', () => addCredential(ctx));
  await t.test('key-specific revoke signs out all sessions and never removes the last passkey', () => revokeCredential(ctx));
  await t.test('attestation budget survives challenge renewal and duplicate credential rollback is retryable', () => enrollmentLimits(ctx));
  await t.test('identity version role suspension password email key revocation and logout invalidate proofs', () => invalidation(ctx));
  await t.test('audit and outbox failures roll back password identity session and grant consumption', () => rollback(ctx));
  await t.test('SQL provenance expiry immutable binding and consumed history reject tampering', () => databaseGuards(ctx));
  await t.test('encrypted non-secret notification delivers once after suspension', () => notifications(ctx));
  await t.test('missing or rotated HMAC key and Redis outage fail closed', () => unavailable(ctx));
  await t.test('strict action registry authentication capability and CORS boundaries', () => boundary(ctx));
  await t.test('fresh WebAuthn proof rejects another key challenge and counter; grant never extends the sid', () => freshProofIsolation(ctx));
  await t.test('reauth audit failure rolls back challenge attempts credential counter and grant issuance', () => proofAuditRollback(ctx));
  await t.test('add and revoke roll back credential identity sessions and grant when outbox or audit fails', () => keyMutationRollback(ctx));
  await t.test('additional enrollment binds sid capability purpose origin RP deadline and active-key limit', () => enrollmentScope(ctx));
});
