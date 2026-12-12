import type { SqlRow, TemplateMetadata } from '../types.js';

export type FeatureValueType = 'boolean' | 'integer';

export interface PlanFeature {
  code: string;
  value_type: FeatureValueType;
  enabled: boolean;
  limit_value: string | null;
}

export interface PublicPlanVersion {
  id: string;
  code: string;
  name: string;
  version_id: string;
  version: number;
  features: PlanFeature[];
  templates: TemplateMetadata[];
}

export interface PublishedPlanSnapshot {
  id: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  version: number;
  features: PlanFeature[];
  template_ids: string[];
}

export interface PlanVersionRow extends SqlRow {
  id: string;
  code: string;
  name: string;
  version_id: string;
  version: number;
}

export interface PlanFeatureRow extends SqlRow {
  plan_version_id: string;
  code: string;
  value_type: FeatureValueType;
  enabled: boolean;
  limit_value: string | null;
}

export interface PlanTemplateRow extends TemplateMetadata {
  plan_version_id: string;
}

export interface PlansRepository {
  listPublicPlans(): Promise<PublicPlanVersion[]>;
  findPublishedVersion(versionId: string): Promise<PublishedPlanSnapshot | undefined>;
  findActivePublishedPlanByCode(code: string): Promise<PublishedPlanSnapshot | undefined>;
}

export interface PlansService {
  listPublicPlans(): Promise<PublicPlanVersion[]>;
  findPublishedVersion(versionId: string): Promise<PublishedPlanSnapshot | undefined>;
  findActivePublishedPlanByCode(code: string): Promise<PublishedPlanSnapshot | undefined>;
}
