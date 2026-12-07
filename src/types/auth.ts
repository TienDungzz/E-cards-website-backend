import type { KeyObject } from 'node:crypto';
import type { AuthenticationResponseJSON, RegistrationResponseJSON, PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON, VerifiedRegistrationResponse, VerifiedAuthenticationResponse } from '@simplewebauthn/server';
import type { SqlRow } from '../types.js';

export type Role = 'customer' | 'staff' | 'admin';
export type WebauthnPolicy = { enabled: true; rpId: string; origins: string[] };
export type WebauthnSettings = { enabled: false } | WebauthnPolicy;
export type AuthSettings = { enabled: false } | {
  enabled: true; privateKey: KeyObject; publicKey: KeyObject; origins: string[]; kid: string;
  issuer: string; audience: string; secureCookie: boolean; cookieName: string; webauthn: WebauthnSettings;
};
export interface UserProjection extends SqlRow {
  id: string; email: string; display_name: string | null; role: Role; email_verified_at: Date | null;
}
export interface UserRow extends UserProjection {
  password_hash: string; status: string; mfa_enabled: boolean; mfa_state: string; mfa_version: string;
}
export interface ActiveUser extends UserProjection { mfa_verified_at: Date | null }
export interface PublicUser { id: string; email: string; display_name: string | null; role: Role; email_verified_at: string }
export interface Identity { sub: string; sid: string; user: PublicUser; assurance: { mfa: boolean } }
export interface SessionRow extends SqlRow {
  id: string; user_id: string; live: boolean; expires_at: Date; revoked_at: Date | null;
  auth_role: Role; mfa_verified_at: Date | null; passkey_active: boolean;
}
export interface RefreshRow extends SqlRow { id: string; used_at: Date | null; revoked_at: Date | null }
export interface RefreshTarget extends SqlRow { id: string; user_id: string; session_id: string }
export interface RefreshMaterial { raw: string; refreshId: string; refreshHash: string }
export type SessionState = { error: string } | { user: UserProjection; sessionId: string; expiresAt: Date };
export interface SessionInput extends RefreshMaterial { userId: string; sessionId: string; passwordHash: string }
export interface RegistrationInput { email: string; password: string; display_name?: string }
export interface LoginInput { email: string; password: string }
export interface EnrollmentInput { password: string; label?: string }
export interface EnrollmentVerification { challenge_id: string; enrollment_token: string; response: RegistrationResponseJSON }
export interface MfaVerification { challenge_id: string; login_token: string; response: AuthenticationResponseJSON }
export type RegistrationOptions = PublicKeyCredentialCreationOptionsJSON;
export type AuthenticationOptions = PublicKeyCredentialRequestOptionsJSON;
export type RegistrationInfo = NonNullable<VerifiedRegistrationResponse['registrationInfo']>;
export type AuthenticationInfo = VerifiedAuthenticationResponse['authenticationInfo'];
export interface CredentialRow extends SqlRow {
  id: string; credential_id: string; public_key: Buffer; sign_count: string | number; device_type: string;
}
export interface ChallengeRow extends SqlRow {
  reauth_grant_id: string | null;
  id: string; user_id: string; session_id: string; live: boolean; consumed_at: Date | null; attempts: number;
  purpose: string; challenge: string; auth_role: Role; password_fingerprint: string; expected_origin: string;
  rp_id: string; credential_label: string; password_verified_at: Date;
}
export interface EnrollmentSuccess { credential: { id: string; label: string }; reauthentication_required: boolean }
export type EnrollmentResult = { error: string } | EnrollmentSuccess;
export interface RegistrationMaterial {
  userId: string; email: string; displayName: string | null; passwordHash: string;
  tokenId: string; tokenHash: string; intentId: string; ciphertext: string;
}
export interface ResetProof { tokenId: string; intentId: string; tokenHash: string; ciphertext: string }
export type ProofChallenge = Pick<ChallengeRow, 'challenge' | 'expected_origin' | 'rp_id' | 'user_id'>;
export type AuthenticationProof = (row: CredentialRow | undefined, challenge: ProofChallenge,
  response: AuthenticationResponseJSON, settings: AuthSettings) => Promise<AuthenticationInfo>;
export type RegistrationProof = (challenge: ProofChallenge, response: RegistrationResponseJSON) => Promise<RegistrationInfo>;
export type ValidChallenge = (challenge: ChallengeRow | undefined, user: UserRow, identity: Identity,
  origin: string | undefined, settings: AuthSettings) => challenge is ChallengeRow;
