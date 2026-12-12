import type { PlansService } from '../types/plans.js';

export function plansController(service: PlansService) {
  return {
    async list() {
      return { data: await service.listPublicPlans() };
    }
  };
}
