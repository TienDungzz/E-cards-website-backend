import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { SqlRow } from '../types.js';
import type { EnrollmentVerification, RegistrationOptions, UserRow } from './auth.js';

export type SetupPurpose = 'bootstrap' | 'recovery';
export interface SetupCapability { request_id: string; setup_token: string }
export interface SetupOptionsInput extends SetupCapability { password: string; label?: string }
export interface SetupVerification extends SetupCapability, EnrollmentVerification {}
export interface ResetInput { ticket: string; reason: 'lost_device' | 'device_replacement' }
export interface ResetVerification extends ResetInput { challenge_id: string; reset_token: string; response: AuthenticationResponseJSON }
export interface OperationsSetup {
  user_id: string; purpose: SetupPurpose; operator_reference: string; ticket: string;
  reason: ResetInput['reason'] | 'initial_admin';
}
export interface SetupRequest extends SqlRow {
  id: string; user_id: string; purpose: SetupPurpose; token_hash: string; auth_role: string; identity_version: string;
  attempts: number; live: boolean; used_at: Date | null; revoked_at: Date | null; expires_at: Date;
  expected_origin: string; rp_id: string;
}
export interface SupportChallenge extends SqlRow {
  id: string; actor_user_id: string; session_id: string; target_user_id: string; actor_version: string; target_version: string;
  payload_hash: string; challenge: string; token_hash: string; expected_origin: string; rp_id: string;
  live: boolean; attempts: number; consumed_at: Date | null;
}
export interface Issuer {
  actor_user_id: string | null; operator_reference: string | null; ticket: string;
  reason: ResetInput['reason'] | 'initial_admin';
}
export type CreateRegistration = (user: UserRow) => Promise<RegistrationOptions>;
export interface SetupIssued extends SetupCapability { expires_at: Date; notification_status: 'queued' | 'disabled' }
export type SetupValidator = (request: SetupRequest | undefined, user: UserRow | undefined,
  origin: string | undefined, policy: import('./auth.js').WebauthnPolicy) => request is SetupRequest;
export type ResetPolicy = (actor: UserRow, target: UserRow) => void;
