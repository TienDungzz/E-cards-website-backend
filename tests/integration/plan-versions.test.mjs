import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../../dist/app.js';
import { migrate, readMigrations } from '../../dist/infrastructure/migrations.js';
import { plansRepository } from '../../dist/repositories/plans.js';
import { plansService } from '../../dist/services/plans.js';
import { fixture } from './postgres.test.mjs';

async function seedTemplates(database) {
  const { rows } = await database.query(`INSERT INTO public.card_templates (code, name, occasion_id, style_id, default_content, is_active, created_at)
    VALUES
      ('tpl-1', 'Template 1', 1, 1, '{"secret":"one"}'::jsonb, true, '2026-01-01T00:00:01.000Z'),
      ('tpl-2', 'Template 2', 2, 2, '{"secret":"two"}'::jsonb, true, '2026-01-01T00:00:02.000Z'),
      ('tpl-draft', 'Draft Template', 1, 1, '{"secret":"draft"}'::jsonb, false, '2026-01-01T00:00:03.000Z')
    RETURNING id, code`);
  return Object.fromEntries(rows.map(row => [row.code, row.id]));
}

async function verifyFeatureAndDraftGuards(database, templates) {
  await database.query("INSERT INTO public.features (code, value_type, description) VALUES ('audio_upload', 'boolean', 'Allow audio uploads')");
  const plusPlan = (await database.query("INSERT INTO public.plans (code, name) VALUES ('plus', 'Plus') RETURNING id")).rows[0].id;
  await assert.rejects(database.query('INSERT INTO public.plan_versions (plan_id, version, is_published) VALUES ($1, 1, true)', [plusPlan]), /draft/);
  const v1 = (await database.query('INSERT INTO public.plan_versions (plan_id, version) VALUES ($1, 1) RETURNING id', [plusPlan])).rows[0].id;
  await assert.rejects(database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v1]), /at least one released template/);
  await assert.rejects(database.query('INSERT INTO public.plan_templates (plan_version_id, template_id) VALUES ($1, $2)', [v1, templates['tpl-draft']]), /unreleased template/);
  await assert.rejects(database.query("INSERT INTO public.plan_features VALUES ($1, 'audio_upload', true, 1)", [v1]), /Boolean feature/);
  await assert.rejects(database.query("INSERT INTO public.plan_features VALUES ($1, 'max_distinct_templates', true, NULL)", [v1]), /requires limit_value/);
  await assert.rejects(database.query("INSERT INTO public.plan_features VALUES ($1, 'max_distinct_templates', false, 2)", [v1]), /Disabled integer/);
  await assert.rejects(database.query("INSERT INTO public.plan_features VALUES ($1, 'max_distinct_templates', true, -1)", [v1]));
  await database.query('INSERT INTO public.plan_templates (plan_version_id, template_id) VALUES ($1, $2), ($1, $3)', [v1, templates['tpl-1'], templates['tpl-2']]);
  await assert.rejects(database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v1]), /max_distinct_templates/);
  await database.query("INSERT INTO public.plan_features VALUES ($1, 'max_distinct_templates', true, 3), ($1, 'audio_upload', true, NULL)", [v1]);
  await assert.rejects(database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v1]), /max_distinct_templates/);
  await database.query("UPDATE public.plan_features SET limit_value=2 WHERE plan_version_id=$1 AND feature_code='max_distinct_templates'", [v1]);
  await assert.rejects(database.query("UPDATE public.features SET value_type='boolean' WHERE code='max_distinct_templates'"), /cannot change while referenced/);
  await database.query('UPDATE public.card_templates SET is_active=false WHERE id=$1', [templates['tpl-2']]);
  await assert.rejects(database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v1]), /unreleased templates/);
  await database.query('UPDATE public.card_templates SET is_active=true WHERE id=$1', [templates['tpl-2']]);
  await database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v1]);
  return { plusPlan, v1 };
}

async function verifyImmutability(database, v1, templates) {
  await assert.rejects(database.query("UPDATE public.plan_features SET limit_value=1 WHERE plan_version_id=$1 AND feature_code='max_distinct_templates'", [v1]), /immutable/);
  await assert.rejects(database.query("DELETE FROM public.plan_features WHERE plan_version_id=$1 AND feature_code='audio_upload'", [v1]), /immutable/);
  await assert.rejects(database.query('DELETE FROM public.plan_templates WHERE plan_version_id=$1 AND template_id=$2', [v1, templates['tpl-1']]), /immutable/);
  await assert.rejects(database.query('UPDATE public.plan_versions SET is_published=false WHERE id=$1', [v1]), /immutable/);
  await assert.rejects(database.query('DELETE FROM public.plan_versions WHERE id=$1', [v1]), /cannot be deleted/);
}

async function verifyPublicAndSnapshotReads(database, app, plusPlan, v1, templates) {
  const service = plansService(plansRepository(database));
  assert.deepEqual((await app.inject('/api/v1/plans')).json(), { data: [] });
  await database.query('UPDATE public.plans SET is_active=true WHERE id=$1', [plusPlan]);
  const v2Draft = (await database.query('INSERT INTO public.plan_versions (plan_id, version) VALUES ($1, 2) RETURNING id', [plusPlan])).rows[0].id;
  await database.query('INSERT INTO public.plan_templates (plan_version_id, template_id) VALUES ($1, $2)', [v2Draft, templates['tpl-1']]);
  await database.query("INSERT INTO public.plan_features VALUES ($1, 'max_distinct_templates', true, 1)", [v2Draft]);
  const first = (await app.inject('/api/v1/plans')).json();
  assert.equal(first.data.length, 1);
  assert.equal(first.data[0].version_id, v1);
  assert.equal(first.data[0].version, 1);
  assert.deepEqual(first.data[0].features, [
    { code: 'audio_upload', value_type: 'boolean', enabled: true, limit_value: null },
    { code: 'max_distinct_templates', value_type: 'integer', enabled: true, limit_value: '2' }
  ]);
  assert.deepEqual(first.data[0].templates.map(item => item.id), [templates['tpl-2'], templates['tpl-1']]);
  assert.equal(first.data[0].templates[0].default_content, undefined);
  await database.query('UPDATE public.plan_versions SET is_published=true WHERE id=$1', [v2Draft]);
  assert.equal((await app.inject('/api/v1/plans')).json().data[0].version, 2);
  await database.query('UPDATE public.card_templates SET is_active=false WHERE id=$1', [templates['tpl-2']]);
  await database.query('UPDATE public.plans SET is_active=false WHERE id=$1', [plusPlan]);
  assert.deepEqual((await app.inject('/api/v1/plans')).json(), { data: [] });
  assert.equal(await service.findActivePublishedPlanByCode('plus'), undefined);
  const historical = await service.findPublishedVersion(v1);
  assert.equal(historical?.id, v1);
  assert.deepEqual(historical?.template_ids, [templates['tpl-2'], templates['tpl-1']]);
}

test('plan versions enforce feature types, released templates, publish immutability and snapshot reads', async t => {
  const { database, config } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const app = buildApp({ config, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  assert.deepEqual((await app.inject('/api/v1/plans')).json(), { data: [] });
  const templates = await seedTemplates(database);
  const { plusPlan, v1 } = await verifyFeatureAndDraftGuards(database, templates);
  await verifyImmutability(database, v1, templates);
  await verifyPublicAndSnapshotReads(database, app, plusPlan, v1, templates);
  assert.equal((await app.inject('/api/v1/plans?code=plus')).statusCode, 400);
});
