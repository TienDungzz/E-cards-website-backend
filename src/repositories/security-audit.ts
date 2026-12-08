import type { QueryClient } from '../types.js';

export async function writeSecurityAudit(client: QueryClient, actorId: string | null, targetId: string, action: string, metadata: Record<string, unknown>) {
  await client.query(`INSERT INTO public.audit_logs(id,actor_user_id,action,target_type,target_id,safe_metadata)
    VALUES(gen_random_uuid(),$1,$2,'user',$3,$4)`, [actorId, action, targetId, metadata]);
}
