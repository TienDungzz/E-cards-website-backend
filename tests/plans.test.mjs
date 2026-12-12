import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/index.js';
import { buildApp } from '../dist/app.js';

test('plans route exposes only public plan fields and rejects unsupported query parameters', async t => {
  const planId = '00000000-0000-4000-8000-000000000010';
  const versionId = '00000000-0000-4000-8000-000000000011';
  const templateId = '00000000-0000-4000-8000-000000000012';
  const database = {
    close: async () => {},
    transaction: callback => callback({
      query: async sql => {
        if (sql.includes('FROM public.plans')) {
          return { rows: [{ id: planId, code: 'plus', name: 'Plus', version_id: versionId, version: 2, internal: 'hidden' }] };
        }
        if (sql.includes('FROM public.plan_features')) {
          return { rows: [{ plan_version_id: versionId, code: 'max_distinct_templates', value_type: 'integer', enabled: true, limit_value: '5', secret: 'x' }] };
        }
        return { rows: [{ plan_version_id: versionId, id: templateId, code: 'bday', name: 'Birthday', occasion_id: 1, style_id: 1, default_content: { private: true } }] };
      }
    })
  };
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false, database, rateStore: { consume: async () => ({ allowed: true }) } });
  t.after(() => app.close());
  const response = await app.inject('/api/v1/plans');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    data: [{
      id: planId, code: 'plus', name: 'Plus', version_id: versionId, version: 2,
      features: [{ code: 'max_distinct_templates', value_type: 'integer', enabled: true, limit_value: '5' }],
      templates: [{ id: templateId, code: 'bday', name: 'Birthday', occasion_id: 1, style_id: 1 }]
    }]
  });
  assert.equal((await app.inject('/api/v1/plans?is_active=false')).statusCode, 400);
});

test('plans route fails safely with 503 when database is unavailable', async t => {
  const app = buildApp({ config: loadConfig({ APP_ENV: 'test' }), logger: false,
    rateStore: { consume: async () => ({ allowed: true }) },
    database: { close: async () => {}, transaction: async () => { throw new Error('private plan sql details'); } } });
  t.after(() => app.close());
  const response = await app.inject('/api/v1/plans');
  assert.equal(response.statusCode, 503);
  assert.equal(response.json().error.code, 'SERVICE_UNAVAILABLE');
  assert.ok(!response.body.includes('private'));
});
