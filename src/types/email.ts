import type { SqlRow, OutboxRow } from '../types.js';
import type { UserRow } from './auth.js';

export interface SecurityNotice {
  id: string; userId: string; purpose: 'mfa_reset' | 'mfa_setup_completed' | 'mfa_credential_revoked' | 'password_changed' |
    'session_revoked' | 'sessions_revoked' | 'refresh_replay'; ciphertext: string;
}
export type PrepareSecurityNotice = (user: UserRow, purpose: SecurityNotice['purpose']) => SecurityNotice | undefined;

export type EmailProvider = 'sendgrid' | 'resend';
export type EmailSettings = { enabled: false } | {
  enabled: true; provider: EmailProvider; apiKey: string; payloadKey: string; from: string; actionOrigin: string;
};
export type EnabledEmail = Extract<EmailSettings, { enabled: true }>;
export interface EmailMessage { id: string; to: string; subject: string; text: string }
export interface DeliveryResult { status: 'accepted' | 'rejected' | 'unknown' | 'retry'; providerMessageId?: string | null; retryAfter?: number }
export interface EmailGateway { send(message: EmailMessage): Promise<DeliveryResult> }
export interface EmailIntent extends SqlRow {
  id: string; user_id: string; purpose: string; status: string; payload_ciphertext: string | null;
  expired: boolean; sending_leased: boolean; used_at: Date | null; user_status: string;
}
export interface ClaimedIntent extends EmailIntent { attemptId: string; jobId: string }
export interface EmailJob extends OutboxRow { aggregate_id: string; attempts: number; available: boolean }
