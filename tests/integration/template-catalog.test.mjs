import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../../dist/app.js';
import { migrate, readMigrations } from '../../dist/infrastructure/migrations.js';
import { fixture } from './postgres.test.mjs';

test('public template catalog pages released metadata and conceals drafts', async t => {
  const { database, config } = await fixture(t);
  await migrate(database, readMigrations(new URL('../../migrations', import.meta.url)));
  const app = buildApp({ config, logger: false, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const path = '/api/v1/card-templates';
  assert.deepEqual((await app.inject(path)).json(), { data: [], meta: { next_cursor: null } });
  const { rows } = await database.query(`INSERT INTO public.card_templates (code,name,default_content,created_at)
    SELECT code, code, '{"secret":"design"}'::jsonb, '2026-01-01T00:00:00.123Z'::timestamptz
    FROM unnest(ARRAY['a','b','draft']) AS code RETURNING id, code`);
  await database.query("UPDATE public.card_templates SET is_active=true WHERE code!='draft'");
  const draft = rows.find(row => row.code === 'draft');
  const ids = rows.filter(row => row !== draft).map(row => row.id).sort().reverse();
  const first = (await app.inject(path + '?limit=1')).json();
  assert.deepEqual(first.data.map(row => row.id), [ids[0]]);
  assert.deepEqual(Object.keys(first.data[0]).sort(), ['code', 'id', 'name', 'occasion_id', 'style_id']);
  await database.query('UPDATE public.card_templates SET is_active=false WHERE id=$1', [ids[0]]);
  const second = (await app.inject(path + '?limit=1&cursor=' + first.meta.next_cursor)).json();
  assert.deepEqual(second.data.map(row => row.id), [ids[1]]);
  assert.equal(second.meta.next_cursor, null);
  assert.deepEqual((await app.inject(path + '/' + ids[1])).json().data, second.data[0]);
  for (const id of [draft.id, ids[0], randomUUID()]) {
    assert.equal((await app.inject(path + '/' + id)).statusCode, 404);
  }
  for (const suffix of ['/invalid', '?limit=101', '?cursor=' + 'A'.repeat(82), '?is_active=false']) {
    assert.equal((await app.inject(path + suffix)).statusCode, 400);
  }
  await assert.rejects(database.query("UPDATE public.card_templates SET occasion_id=-1 WHERE code='a'"), { code: '23503' });
});
