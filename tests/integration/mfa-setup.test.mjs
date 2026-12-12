import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { virtualPasskey } from '../helpers/virtual-passkey.mjs';
import { setupFixture, seed, login, auth, support, password, origin, issueOperations, operationsInput,
  setupOptions, setupFinish, capability, resetOptions, reset, resetInput } from '../helpers/mfa-setup.mjs';
import { deliverEmail } from '../../dist/services/email.js';
import { buildApp } from '../../dist/app.js';

async function bootstrapAtomic(ctx) {
  const candidate = await seed(ctx);
  await assert.rejects(issueOperations(ctx, candidate, 'bootstrap', () => { throw new Error('Protected output unavailable.'); }));
  const user = (await ctx.database.query('SELECT role,mfa_enabled,mfa_state FROM public.users WHERE id=$1', [candidate.id])).rows[0];
  assert.deepEqual(user, { role: 'customer', mfa_enabled: false, mfa_state: 'active' });
  assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.audit_logs')).rows[0].n, 0);
  const candidates = [candidate, await seed(ctx)];
  const results = await Promise.allSettled(candidates.map(user => issueOperations(ctx, user, 'bootstrap')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const index = results.findIndex(r => r.status === 'fulfilled');
  ctx.bootstrap = candidates[index]; ctx.bootstrapCap = results[index].value;
  assert.equal((await ctx.database.query("SELECT count(*)::int AS n FROM public.users WHERE role='admin'")).rows[0].n, 1);
}

async function bootstrapProof(ctx) {
  const user = ctx.bootstrap, cap = ctx.bootstrapCap, key = virtualPasskey();
  assert.equal((await auth(ctx, 'login', { email: user.email, password })).statusCode, 403);
  const status = await auth(ctx, 'mfa/setup/status', capability(cap));
  assert.equal(status.statusCode, 200); assert.equal(status.json().data.status, 'registration_required');
  assert.equal(status.json().data.purpose, 'bootstrap');
  const noBusiness = await ctx.app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${cap.setup_token}` } });
  assert.equal(noBusiness.statusCode, 401);
  assert.equal((await setupOptions(ctx, cap, { password: 'wrong password' })).statusCode, 401);
  const options = await setupOptions(ctx, cap); assert.equal(options.statusCode, 200, options.body);
  const pending = options.json().data;
  assert.equal((await setupFinish(ctx, cap, pending, key.registration(pending.public_key.challenge, { uv: false }))).statusCode, 401);
  const response = key.registration(pending.public_key.challenge);
  const results = await Promise.all([setupFinish(ctx, cap, pending, response), setupFinish(ctx, cap, pending, response)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 401]);
  assert.equal(results.find(r => r.statusCode === 201).json().data.access_token, undefined);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(cap))).statusCode, 401);
  ctx.admin = await login(ctx, { ...user, key, counter: 0 });
  assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1', [user.id])).rows[0].n, 1);
}

async function operationsCli(ctx) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ecards-mfa-ops-'));
  const input = path.join(directory, 'input.json'), output = path.join(directory, 'capability.json');
  fs.writeFileSync(input, JSON.stringify(operationsInput(ctx.admin, 'recovery')), { mode: 0o600 });
  const env = { ...process.env, MFA_OPERATIONS_DATABASE_URL: ctx.config.databaseUrl,
    DATABASE_CA_CERT_PATH: ctx.config.databaseCaPath, AUTH_ALLOWED_ORIGINS: origin, WEBAUTHN_RP_ID: 'localhost', AUTH_ENABLED: 'false' };
  try {
    const run = () => spawnSync(process.execPath, ['scripts/mfa-setup.mjs', '--input', input, '--output', output], { env, encoding: 'utf8', timeout: 20000 });
    const result = run(); assert.equal(result.status, 0, result.stderr);
    const issued = JSON.parse(fs.readFileSync(output, 'utf8'));
    assert.equal(result.stdout.includes(issued.setup_token), false);
    assert.equal(fs.statSync(output).mode & 0o777, 0o600);
    const version = (await ctx.database.query('SELECT mfa_version FROM public.users WHERE id=$1', [ctx.admin.id])).rows[0].mfa_version;
    assert.equal(run().status, 1);
    assert.equal((await ctx.database.query('SELECT mfa_version FROM public.users WHERE id=$1', [ctx.admin.id])).rows[0].mfa_version, version);
    assert.equal((await auth(ctx, 'mfa/setup/status', capability(issued))).statusCode, 200);
    const options = (await setupOptions(ctx, issued)).json().data, key = virtualPasskey();
    assert.equal((await setupFinish(ctx, issued, options, key.registration(options.public_key.challenge))).statusCode, 201);
    ctx.admin = await login(ctx, { ...ctx.admin, key, counter: 0 });
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
    fs.unlinkSync(input); fs.rmdirSync(directory);
  }
}

async function recoveryFlow(ctx) {
  const actor = await login(ctx, await seed(ctx, 'staff', true)), target = await login(ctx, await seed(ctx, 'customer', true));
  const pending = await resetOptions(ctx, actor, target);
  const payload = { ...resetInput, challenge_id: pending.challenge_id, reset_token: pending.reset_token,
    response: actor.key.assertion(pending.public_key.challenge, { counter: ++actor.counter }) };
  const results = await Promise.all([support(ctx, target, 'recoveries', payload, actor.token), support(ctx, target, 'recoveries', payload, actor.token)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 401]);
  const cap = results.find(r => r.statusCode === 201).json().data;
  assert.equal(cap.notification_status, 'queued'); assert.equal(cap.access_token, undefined);
  assert.equal((await ctx.app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${target.token}` } })).statusCode, 401);
  assert.equal((await auth(ctx, 'refresh', {}, null, { cookie: target.cookie })).statusCode, 401);
  assert.equal((await auth(ctx, 'login', { email: target.email, password })).statusCode, 403);
  assert.ok((await ctx.database.query('SELECT revoked_at FROM public.webauthn_credentials WHERE credential_id=$1', [target.key.id])).rows[0].revoked_at);
  const key = virtualPasskey(), options = await setupOptions(ctx, cap); assert.equal(options.statusCode, 200, options.body);
  const p = options.json().data, response = key.registration(p.public_key.challenge);
  const verified = await Promise.all([setupFinish(ctx, cap, p, response), setupFinish(ctx, cap, p, response)]);
  assert.deepEqual(verified.map(r => r.statusCode).sort(), [201, 401]);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(cap))).statusCode, 401);
  const renewed = await login(ctx, { ...target, key, counter: 0 }); assert.ok(renewed.token);
  ctx.actor = actor; ctx.target = target; ctx.usedCap = cap;
}

async function recoveryPermissions(ctx) {
  const customer = await login(ctx, await seed(ctx)), actor = ctx.actor, target = await seed(ctx, 'staff', true);
  assert.equal((await support(ctx, target, 'recovery-options', resetInput)).statusCode, 401);
  assert.equal((await support(ctx, target, 'recovery-options', resetInput, customer.token)).statusCode, 403);
  assert.equal((await support(ctx, actor, 'recovery-options', resetInput, actor.token)).statusCode, 403);
  assert.equal((await support(ctx, ctx.admin, 'recovery-options', resetInput, actor.token)).statusCode, 403);
  assert.equal((await support(ctx, target, 'recovery-options', resetInput, actor.token, { 'x-csrf-protection': '' })).statusCode, 403);
  assert.equal((await support(ctx, target, 'recovery-options', { ...resetInput, role: 'admin' }, actor.token)).statusCode, 400);
  assert.equal((await support(ctx, target, 'recovery-options', resetInput, actor.token, { origin: 'https://evil.example' })).statusCode, 403);
  const cap = await reset(ctx, actor, target);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(cap))).statusCode, 200);
  const newAdmin = await seed(ctx, 'admin', true);
  await assert.rejects(issueOperations(ctx, ctx.admin, 'recovery'));
  const adminReset = await reset(ctx, ctx.admin, newAdmin);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(adminReset))).statusCode, 200);
}

async function supportProofFailures(ctx) {
  const actor = ctx.actor, target = await seed(ctx, 'customer', true), other = await seed(ctx, 'customer', true);
  const pending = await resetOptions(ctx, actor, target);
  const base = { ...resetInput, challenge_id: pending.challenge_id, reset_token: pending.reset_token };
  const good = actor.key.assertion(pending.public_key.challenge, { counter: actor.counter + 1 });
  assert.equal((await support(ctx, target, 'recoveries', { ...base, ticket: 'DIFFERENT-TICKET', response: good }, actor.token)).statusCode, 401);
  assert.equal((await support(ctx, other, 'recoveries', { ...base, response: good }, actor.token)).statusCode, 401);
  const bad = virtualPasskey().assertion(pending.public_key.challenge); bad.id = actor.key.id;
  for (let i = 0; i < 3; i++) assert.equal((await support(ctx, target, 'recoveries', { ...base, response: bad }, actor.token)).statusCode, 401);
  assert.equal((await support(ctx, target, 'recoveries', { ...base, response: good }, actor.token)).statusCode, 401);
  assert.equal((await ctx.database.query('SELECT attempts FROM public.mfa_support_challenges WHERE id=$1', [pending.challenge_id])).rows[0].attempts, 5);
  assert.equal((await ctx.database.query('SELECT mfa_state FROM public.users WHERE id=$1', [target.id])).rows[0].mfa_state, 'active');
  for (const options of [{ uv: false }, { origin: 'https://evil.example' }, { rpId: 'other.example' }]) {
    const p = await resetOptions(ctx, actor, target);
    assert.equal((await support(ctx, target, 'recoveries', { ...resetInput, challenge_id: p.challenge_id, reset_token: p.reset_token,
      response: actor.key.assertion(p.public_key.challenge, { ...options, counter: actor.counter + 1 }) }, actor.token)).statusCode, 401);
  }
}

async function invalidation(ctx) {
  const target = await seed(ctx, 'customer', true), actor = ctx.actor;
  const pending = await resetOptions(ctx, actor, target);
  await ctx.database.query("UPDATE public.users SET password_hash='changed-for-test' WHERE id=$1", [target.id]);
  const result = await support(ctx, target, 'recoveries', { ...resetInput, challenge_id: pending.challenge_id, reset_token: pending.reset_token,
    response: actor.key.assertion(pending.public_key.challenge, { counter: actor.counter + 1 }) }, actor.token);
  assert.equal(result.statusCode, 401);
  const cap = await reset(ctx, actor, target), options = await setupOptions(ctx, cap, { password: 'wrong' });
  assert.equal(options.statusCode, 401);
  await ctx.database.query('UPDATE public.users SET password_hash=$2 WHERE id=$1', [target.id, ctx.encoded]);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(cap))).statusCode, 401);
  const fresh = await reset(ctx, actor, target);
  const p = (await setupOptions(ctx, fresh)).json().data, key = virtualPasskey();
  const replacement = await reset(ctx, actor, target);
  assert.equal((await setupFinish(ctx, fresh, p, key.registration(p.public_key.challenge))).statusCode, 401);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(replacement))).statusCode, 200);
}

async function setupLimits(ctx) {
  const target = await seed(ctx, 'customer', true), cap = await reset(ctx, ctx.actor, target);
  for (let i = 0; i < 5; i++) assert.equal((await setupOptions(ctx, cap, { password: 'incorrect' })).statusCode, 401);
  assert.equal((await setupOptions(ctx, cap)).statusCode, 401);
  assert.equal((await ctx.database.query('SELECT attempts FROM public.mfa_setup_requests WHERE id=$1', [cap.request_id])).rows[0].attempts, 5);
  const fresh = await reset(ctx, ctx.actor, target);
  const first = (await setupOptions(ctx, fresh)).json().data, key = virtualPasskey();
  for (let i = 0; i < 5; i++) {
    const options = i === 0 ? first : (await setupOptions(ctx, fresh)).json().data;
    assert.equal((await setupFinish(ctx, fresh, options, key.registration('wrong-challenge'))).statusCode, 401);
  }
  assert.equal((await setupOptions(ctx, fresh)).statusCode, 401);
  const expired = await reset(ctx, ctx.actor, target);
  await ctx.database.query("UPDATE public.mfa_setup_requests SET expires_at=created_at+interval '1 microsecond' WHERE id=$1", [expired.request_id]);
  assert.equal((await auth(ctx, 'mfa/setup/status', capability(expired))).statusCode, 401);
}

async function transactionRollback(ctx) {
  const target = await login(ctx, await seed(ctx, 'customer', true)), actor = ctx.actor;
  const pending = await resetOptions(ctx, actor, target, { ...resetInput, ticket: 'ROLLBACK-TEST' });
  const payload = { ...resetInput, ticket: 'ROLLBACK-TEST', challenge_id: pending.challenge_id, reset_token: pending.reset_token,
    response: actor.key.assertion(pending.public_key.challenge, { counter: ++actor.counter }) };
  await ctx.database.query(`CREATE FUNCTION public.reject_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.safe_metadata->>'ticket'='ROLLBACK-TEST' THEN RAISE EXCEPTION 'test audit unavailable'; END IF; RETURN NEW; END; $$;
    CREATE TRIGGER reject_test_audit BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.reject_test_audit()`);
  try {
    assert.equal((await support(ctx, target, 'recoveries', payload, actor.token)).statusCode, 500);
    assert.equal((await ctx.app.inject({ url: '/api/v1/auth/me', headers: { authorization: `Bearer ${target.token}` } })).statusCode, 200);
    assert.equal((await ctx.database.query('SELECT revoked_at FROM public.webauthn_credentials WHERE credential_id=$1', [target.key.id])).rows[0].revoked_at, null);
    assert.equal((await ctx.database.query('SELECT attempts,consumed_at FROM public.mfa_support_challenges WHERE id=$1', [pending.challenge_id])).rows[0].attempts, 0);
  } finally { await ctx.database.query('DROP TRIGGER reject_test_audit ON public.audit_logs; DROP FUNCTION public.reject_test_audit()'); }
  assert.equal((await support(ctx, target, 'recoveries', payload, actor.token)).statusCode, 201);
}

async function supportSessionScope(ctx) {
  const actor = await login(ctx, await seed(ctx, 'staff', true)), target = await seed(ctx, 'customer', true);
  const pending = await resetOptions(ctx, actor, target), second = await login(ctx, actor);
  const input = { ...resetInput, challenge_id: pending.challenge_id, reset_token: pending.reset_token,
    response: actor.key.assertion(pending.public_key.challenge, { counter: second.counter + 1 }) };
  assert.equal((await support(ctx, target, 'recoveries', input, second.token)).statusCode, 401);
  await ctx.database.query("UPDATE public.mfa_support_challenges SET expires_at=created_at+interval '1 microsecond' WHERE id=$1", [pending.challenge_id]);
  assert.equal((await support(ctx, target, 'recoveries', input, actor.token)).statusCode, 401);
  const next = await resetOptions(ctx, actor, target);
  assert.equal((await auth(ctx, 'logout', {}, null, { cookie: actor.cookie })).statusCode, 204);
  assert.equal((await support(ctx, target, 'recoveries', { ...input, challenge_id: next.challenge_id, reset_token: next.reset_token,
    response: actor.key.assertion(next.public_key.challenge, { counter: second.counter + 1 }) }, actor.token)).statusCode, 401);
  const last = await resetOptions(ctx, second, target);
  await ctx.database.query('UPDATE public.webauthn_credentials SET revoked_at=clock_timestamp() WHERE credential_id=$1', [actor.key.id]);
  assert.equal((await support(ctx, target, 'recoveries', { ...input, challenge_id: last.challenge_id, reset_token: last.reset_token,
    response: actor.key.assertion(last.public_key.challenge, { counter: second.counter + 1 }) }, second.token)).statusCode, 401);
}

async function setupProofScope(ctx) {
  const a = await seed(ctx, 'customer', true), b = await seed(ctx, 'customer', true);
  const ca = await reset(ctx, ctx.actor, a), cb = await reset(ctx, ctx.actor, b);
  const pa = (await setupOptions(ctx, ca)).json().data, pb = (await setupOptions(ctx, cb)).json().data;
  const key = virtualPasskey();
  assert.equal((await setupFinish(ctx, cb, pa, key.registration(pa.public_key.challenge))).statusCode, 401);
  assert.equal((await auth(ctx, 'mfa/setup/status', { ...capability(ca), setup_token: 'A'.repeat(43) })).statusCode, 401);
  assert.equal((await auth(ctx, 'mfa/login-verifications', { challenge_id: pa.challenge_id, login_token: pa.enrollment_token,
    response: key.assertion(pa.public_key.challenge) })).statusCode, 401);
  assert.equal((await setupFinish(ctx, ca, pa, a.key.registration(pa.public_key.challenge))).statusCode, 401);
  assert.equal((await ctx.database.query('SELECT mfa_state FROM public.users WHERE id=$1', [a.id])).rows[0].mfa_state, 'recovery_pending');
  await ctx.database.query("UPDATE public.mfa_setup_requests SET expires_at=created_at+interval '1 microsecond' WHERE id=$1", [cb.request_id]);
  assert.equal((await setupFinish(ctx, cb, pb, key.registration(pb.public_key.challenge))).statusCode, 401);
  const next = await reset(ctx, ctx.actor, b), p = (await setupOptions(ctx, next)).json().data;
  await ctx.database.query("UPDATE public.mfa_challenges SET expires_at=created_at+interval '1 microsecond' WHERE id=$1", [p.challenge_id]);
  assert.equal((await setupFinish(ctx, next, p, key.registration(p.public_key.challenge))).statusCode, 401);
}

async function disabledNotifications(ctx) {
  const app = buildApp({ config: { ...ctx.config, auth: ctx.settings, email: { enabled: false } }, database: { ...ctx.database, close: async () => {} }, logger: false,
    rateStore: { consume: async () => ({ allowed: true }) } });
  try {
    const isolated = { ...ctx, app }, target = await seed(ctx, 'customer', true);
    const cap = await reset(isolated, ctx.actor, target);
    assert.equal(cap.notification_status, 'disabled');
    assert.equal((await ctx.database.query('SELECT count(*)::int AS n FROM public.email_delivery_intents WHERE user_id=$1', [target.id])).rows[0].n, 0);
    const p = (await setupOptions(isolated, cap)).json().data, key = virtualPasskey();
    const result = await setupFinish(isolated, cap, p, key.registration(p.public_key.challenge));
    assert.equal(result.statusCode, 201); assert.equal(result.json().data.notification_status, 'disabled');
  } finally { await app.close(); }
}

async function databaseAndNotifications(ctx) {
  const target = await seed(ctx, 'customer', true), cap = await reset(ctx, ctx.actor, target);
  await assert.rejects(ctx.database.query('UPDATE public.mfa_setup_requests SET token_hash=$2 WHERE id=$1', [cap.request_id, 'a'.repeat(64)]));
  await assert.rejects(ctx.database.query("UPDATE public.mfa_setup_requests SET expires_at=expires_at+interval '1 second' WHERE id=$1", [cap.request_id]));
  await assert.rejects(ctx.database.query('UPDATE public.users SET mfa_enabled=false WHERE id=$1', [target.id]), { code: '23514' });
  await assert.rejects(ctx.database.query("UPDATE public.audit_logs SET action='tampered'"));
  await assert.rejects(ctx.database.query('DELETE FROM public.audit_logs'));
  await assert.rejects(ctx.database.query('TRUNCATE public.audit_logs'));
  const jobs = (await ctx.database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    WHERE i.user_id=$1 AND i.purpose='mfa_reset'`, [target.id])).rows;
  assert.equal(jobs.length, 1);
  await ctx.database.query('UPDATE public.users SET password_hash=$2 WHERE id=$1', [target.id, ctx.encoded + '-changed']);
  let sent = 0;
  const gateway = { send: async message => {
    assert.equal(message.text.includes(cap.setup_token), false); assert.equal(message.text.includes(target.email), false);
    assert.match(message.text, /MFA setup was authorized/); sent++; return { status: 'accepted' };
  } };
  await deliverEmail(ctx.database, jobs[0].id, ctx.email, gateway);
  await deliverEmail(ctx.database, jobs[0].id, ctx.email, gateway);
  assert.equal(sent, 1);
  const completed = (await ctx.database.query(`SELECT o.id FROM public.outbox_jobs o JOIN public.email_delivery_intents i ON i.id=o.aggregate_id
    WHERE i.user_id=$1 AND i.purpose='mfa_setup_completed'`, [ctx.target.id])).rows;
  assert.equal(completed.length, 1);
  await deliverEmail(ctx.database, completed[0].id, ctx.email, { send: async message => {
    assert.match(message.text, /new MFA passkey/); assert.equal(message.text.includes(ctx.usedCap.setup_token), false); return { status: 'accepted' };
  } });
  const audits = JSON.stringify((await ctx.database.query('SELECT safe_metadata FROM public.audit_logs')).rows);
  for (const value of [cap.setup_token, ctx.usedCap.setup_token, password, ctx.encoded, target.email]) assert.equal(audits.includes(value), false);
}

test('MFA bootstrap and support recovery remain limited until real WebAuthn enrollment and fresh login', async t => {
  const ctx = await setupFixture(t);
  await t.test('operations output failure rolls back; concurrent bootstrap can create only one pending admin', () => bootstrapAtomic(ctx));
  await t.test('bootstrap capability cannot act as JWT and attestation can complete exactly once', () => bootstrapProof(ctx));
  await t.test('last-admin operations CLI needs no signing key and never overwrites its protected output', () => operationsCli(ctx));
  await t.test('staff reset revokes target sessions and keys; replacement requires password and new attestation', () => recoveryFlow(ctx));
  await t.test('support role, self-reset, CSRF and admin escalation restrictions', () => recoveryPermissions(ctx));
  await t.test('support proof binds payload target RP origin UV and five attempts', () => supportProofFailures(ctx));
  await t.test('identity changes and reissued capabilities invalidate prior setup and support proofs', () => invalidation(ctx));
  await t.test('password and attestation budgets survive challenge renewal; expired capabilities fail closed', () => setupLimits(ctx));
  await t.test('audit failure rolls back revocation, passkey counter and capability issuance', () => transactionRollback(ctx));
  await t.test('support proof is bound to exact session, deadline and active actor credential', () => supportSessionScope(ctx));
  await t.test('setup cannot cross users or login purpose, reuse old credential or outlive either deadline', () => setupProofScope(ctx));
  await t.test('database identities and audit are protected; non-secret email notifications survive identity changes', () => databaseAndNotifications(ctx));
  await t.test('disabled email reports disabled explicitly and never pretends to queue a notification', () => disabledNotifications(ctx));
});
