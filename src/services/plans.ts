import type { PlanFeature, PlansRepository, PlansService, PublicPlanVersion, PublishedPlanSnapshot } from '../types/plans.js';

const projectFeature = ({ code, value_type, enabled, limit_value }: PlanFeature): PlanFeature => ({
  code, value_type, enabled, limit_value
});

const projectPlan = ({ id, code, name, version_id, version, features, templates }: PublicPlanVersion): PublicPlanVersion => ({
  id, code, name, version_id, version,
  features: features.map(projectFeature),
  templates: templates.map(({ id: templateId, code: templateCode, name: templateName, occasion_id, style_id }) => ({
    id: templateId, code: templateCode, name: templateName, occasion_id, style_id
  }))
});

const projectSnapshot = (snapshot: PublishedPlanSnapshot | undefined): PublishedPlanSnapshot | undefined => snapshot && ({
  id: snapshot.id, plan_id: snapshot.plan_id, plan_code: snapshot.plan_code, plan_name: snapshot.plan_name,
  version: snapshot.version, features: snapshot.features.map(projectFeature), template_ids: [...snapshot.template_ids]
});

export function plansService(repository: PlansRepository): PlansService {
  return {
    async listPublicPlans() {
      return (await repository.listPublicPlans()).map(projectPlan);
    },
    async findPublishedVersion(versionId) {
      return projectSnapshot(await repository.findPublishedVersion(versionId));
    },
    async findActivePublishedPlanByCode(code) {
      return projectSnapshot(await repository.findActivePublishedPlanByCode(code));
    }
  };
}
