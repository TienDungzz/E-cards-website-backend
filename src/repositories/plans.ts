import type { Database, QueryClient, TemplateMetadata } from '../types.js';
import type { PlanFeature, PlanFeatureRow, PlanTemplateRow, PlanVersionRow, PlansRepository, PublicPlanVersion, PublishedPlanSnapshot } from '../types/plans.js';

const PUBLIC_PLANS_SQL = `SELECT id, code, name, version_id, version FROM (
  SELECT DISTINCT ON (p.id) p.id, p.code, p.name, pv.id AS version_id, pv.version
  FROM public.plans p
  JOIN public.plan_versions pv ON pv.plan_id = p.id AND pv.is_published
  WHERE p.is_active
  ORDER BY p.id, pv.version DESC
) latest ORDER BY code ASC, id ASC`;

const FEATURES_SQL = `SELECT pf.plan_version_id, pf.feature_code AS code, f.value_type, pf.enabled,
  pf.limit_value::text AS limit_value
  FROM public.plan_features pf JOIN public.features f ON f.code = pf.feature_code
  WHERE pf.plan_version_id = ANY($1::uuid[]) ORDER BY pf.feature_code ASC`;

const ACTIVE_TEMPLATES_SQL = `SELECT pt.plan_version_id, ct.id, ct.code, ct.name, ct.occasion_id, ct.style_id
  FROM public.plan_templates pt JOIN public.card_templates ct ON ct.id = pt.template_id
  WHERE pt.plan_version_id = ANY($1::uuid[]) AND ct.is_active ORDER BY ct.created_at DESC, ct.id DESC`;

const VERSION_BY_ID_SQL = `SELECT p.id, p.code, p.name, pv.id AS version_id, pv.version
  FROM public.plan_versions pv JOIN public.plans p ON p.id = pv.plan_id
  WHERE pv.id = $1 AND pv.is_published`;

const ACTIVE_VERSION_BY_CODE_SQL = `SELECT p.id, p.code, p.name, pv.id AS version_id, pv.version
  FROM public.plans p JOIN public.plan_versions pv ON pv.plan_id = p.id AND pv.is_published
  WHERE p.code = $1 AND p.is_active ORDER BY pv.version DESC LIMIT 1`;

const VERSION_TEMPLATE_IDS_SQL = `SELECT pt.template_id FROM public.plan_templates pt
  JOIN public.card_templates ct ON ct.id = pt.template_id
  WHERE pt.plan_version_id = $1 AND ($2::boolean = false OR ct.is_active)
  ORDER BY ct.created_at DESC, ct.id DESC`;

function groupByVersion<Row extends { plan_version_id: string }, Item>(rows: readonly Row[], map: (row: Row) => Item) {
  const grouped = new Map<string, Item[]>();
  for (const row of rows) {
    const bucket = grouped.get(row.plan_version_id);
    if (bucket) bucket.push(map(row));
    else grouped.set(row.plan_version_id, [map(row)]);
  }
  return grouped;
}

const toFeature = ({ code, value_type, enabled, limit_value }: PlanFeatureRow): PlanFeature => ({ code, value_type, enabled, limit_value });
const toTemplate = ({ id, code, name, occasion_id, style_id }: PlanTemplateRow): TemplateMetadata => ({ id, code, name, occasion_id, style_id });

async function readSnapshot(client: QueryClient, row: PlanVersionRow | undefined, activeOnly: boolean): Promise<PublishedPlanSnapshot | undefined> {
  if (!row) return undefined;
  const features = await client.query<PlanFeatureRow>(FEATURES_SQL, [[row.version_id]]);
  const templates = await client.query<{ template_id: string }>(VERSION_TEMPLATE_IDS_SQL, [row.version_id, activeOnly]);
  return {
    id: row.version_id, plan_id: row.id, plan_code: row.code, plan_name: row.name, version: row.version,
    features: features.rows.map(toFeature), template_ids: templates.rows.map(item => item.template_id)
  };
}

export function plansRepository(database: Database | undefined): PlansRepository {
  async function run<T>(operation: (client: QueryClient) => Promise<T>): Promise<T> {
    if (!database) throw Object.assign(new Error('Database unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    try { return await database.transaction(operation); } catch {
      throw Object.assign(new Error('Plans catalog unavailable.'), { code: 'DEPENDENCY_UNAVAILABLE' });
    }
  }
  return {
    listPublicPlans: () => run(async client => {
      const versions = (await client.query<PlanVersionRow>(PUBLIC_PLANS_SQL)).rows;
      if (!versions.length) return [];
      const ids = versions.map(row => row.version_id);
      const featureRows = await client.query<PlanFeatureRow>(FEATURES_SQL, [ids]);
      const templateRows = await client.query<PlanTemplateRow>(ACTIVE_TEMPLATES_SQL, [ids]);
      const features = groupByVersion(featureRows.rows, toFeature);
      const templates = groupByVersion(templateRows.rows, toTemplate);
      return versions.map((row): PublicPlanVersion => ({
        id: row.id, code: row.code, name: row.name, version_id: row.version_id, version: row.version,
        features: features.get(row.version_id) ?? [], templates: templates.get(row.version_id) ?? []
      }));
    }),
    findPublishedVersion: versionId => run(async client => {
      const { rows } = await client.query<PlanVersionRow>(VERSION_BY_ID_SQL, [versionId]);
      return readSnapshot(client, rows[0], false);
    }),
    findActivePublishedPlanByCode: code => run(async client => {
      const { rows } = await client.query<PlanVersionRow>(ACTIVE_VERSION_BY_CODE_SQL, [code.trim().toLowerCase()]);
      return readSnapshot(client, rows[0], true);
    })
  };
}
