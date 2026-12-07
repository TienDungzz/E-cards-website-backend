import type { Database, QueryClient } from '../../types.js';
import type { UserRow, WebauthnPolicy } from '../../types/auth.js';
import type { SetupCapability, SetupRequest, SetupValidator } from '../../types/mfa-setup.js';
import { hashToken } from '../../utils/auth/tokens.js';

export async function readSetup(database: Database, input: SetupCapability) {
  const request = (await database.query<SetupRequest>(`SELECT *,expires_at>clock_timestamp() AS live
    FROM public.mfa_setup_requests WHERE id=$1 AND token_hash=$2`, [input.request_id, hashToken(input.setup_token)])).rows[0];
  const user = request ? (await database.query<UserRow>('SELECT * FROM public.users WHERE id=$1', [request.user_id])).rows[0] : undefined;
  return { request, user };
}

export async function lockSetup(client: QueryClient, input: SetupCapability) {
  const target = (await client.query<{ user_id: string }>('SELECT user_id FROM public.mfa_setup_requests WHERE id=$1 AND token_hash=$2',
    [input.request_id, hashToken(input.setup_token)])).rows[0];
  const user = target ? (await client.query<UserRow>('SELECT * FROM public.users WHERE id=$1 FOR UPDATE', [target.user_id])).rows[0] : undefined;
  const request = (await client.query<SetupRequest>(`SELECT *,expires_at>clock_timestamp() AS live
    FROM public.mfa_setup_requests WHERE id=$1 AND token_hash=$2 FOR UPDATE`, [input.request_id, hashToken(input.setup_token)])).rows[0];
  return { request, user };
}

export async function setupFailure(client: QueryClient, requestId: string) {
  await client.query('UPDATE public.mfa_setup_requests SET revoked_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE revoked_at END WHERE id=$1', [requestId]);
  await client.query(`UPDATE public.mfa_challenges SET consumed_at=CASE WHEN attempts>=5 THEN clock_timestamp() ELSE consumed_at END
    WHERE setup_request_id=$1`, [requestId]);
  return { error: 'MFA_SETUP_INVALID' };
}

export async function setupStatus(database: Database, input: SetupCapability, policy: WebauthnPolicy, origin: string | undefined, validate: SetupValidator) {
  const { request, user } = await readSetup(database, input);
  if (!validate(request, user, origin, policy)) return { error: 'MFA_SETUP_INVALID' };
  return { status: 'registration_required', purpose: request.purpose, expires_at: request.expires_at };
}
