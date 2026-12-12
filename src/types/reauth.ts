import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { SqlRow } from '../types.js';
import type { UserRow, CredentialRow, SessionRow } from './auth.js';

export type ReauthAction = 'mfa.credentials.add' | 'mfa.credentials.revoke' | 'account.password.change';
export type ReauthIntent = { action: 'mfa.credentials.add'; resource_id: string; payload: { label: string } }
  | { action: 'mfa.credentials.revoke'; resource_id: string; payload: Record<string, never> }
  | { action: 'account.password.change'; resource_id: string; payload: { password: string } };
export type ReauthMethod = 'password' | 'webauthn';
export interface ReauthVerification { challenge_id: string; challenge_token: string; password?: string; response?: AuthenticationResponseJSON }
export interface ReauthBinding {
  action: ReauthAction; resource_id: string; payload_hash: string; binding_key_id: string; identity_version: string;
}
export interface ReauthChallenge extends SqlRow, ReauthBinding {
  id: string; user_id: string; session_id: string; method: ReauthMethod; challenge: string;
  expected_origin: string; rp_id: string | null; attempts: number; live: boolean; consumed_at: Date | null;
}
export interface ReauthGrant extends SqlRow, ReauthBinding {
  id: string; user_id: string; session_id: string; verified_method: ReauthMethod; credential_id: string | null;
  expected_origin: string; rp_id: string | null; attempts: number; live: boolean; consumed_at: Date | null; revoked_at: Date | null;
}
export interface ReauthState { user: UserRow; session: SessionRow }
export interface ReauthResource extends ReauthState { credentials: CredentialRow[] }
export interface CredentialOptionsInput { label: string; version: string }
export interface PasswordChangeInput { password: string; version: string }
export interface CredentialMetadata extends SqlRow {
  id: string; label: string; created_at: Date; last_used_at: Date | null; current_session: boolean;
}
export interface ReauthConsumer {
  origin: string; rpId: string | undefined;
  bind(intent: ReauthIntent, version: string): ReauthBinding;
}
