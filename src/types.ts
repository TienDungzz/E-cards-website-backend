import type { QueryResult } from 'pg';
import type { Redis } from 'ioredis';
import type { FastifyServerOptions } from 'fastify';
import type { AuthSettings } from './types/auth.js';
import type { EmailSettings } from './types/email.js';

export type Environment = 'local' | 'test' | 'staging' | 'production';
export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
export type EnvironmentValues = Readonly<Record<string, string | undefined>>;

export interface RedisSettings {
  redisUrl: string | undefined;
  redisCaPath: string | undefined;
  rateLimitKeySecret: string | undefined;
  queuePrefix: string;
  redisTimeoutMs: number;
  workerConcurrency: number;
}

export interface AppConfig extends RedisSettings {
  reauthBindingSecret: string | undefined;
  auth: AuthSettings;
  email: EmailSettings;
  environment: Environment;
  host: string;
  port: number;
  logLevel: LogLevel;
  bodyLimit: number;
  databaseUrl: string | undefined;
  databaseCaPath: string | undefined;
  databasePoolSize: number;
  databaseTimeoutMs: number;
  databaseTransactionTimeoutMs: number;
  databaseIdleTransactionTimeoutMs: number;
}

export type SqlRow = Record<string, unknown>;
export interface QueryClient {
  query<Row extends SqlRow = SqlRow>(text: string, values?: unknown[]): Promise<QueryResult<Row>>;
}
export interface Database extends QueryClient {
  transaction<T>(callback: (client: QueryClient) => Promise<T>): Promise<T>;
  check(): Promise<void>;
  close(): Promise<void>;
}

export type RedisPort = Pick<Redis, 'status' | 'connect' | 'disconnect' | 'ping' | 'eval'>;
export interface RateResult { allowed: boolean; retryAfter?: number }
export interface RateStore { consume(key: string, limit: number, windowMs: number): Promise<RateResult> }
export interface AppOptions {
  config?: AppConfig;
  database?: Database;
  redis?: RedisPort;
  rateStore?: RateStore;
  logger?: FastifyServerOptions['logger'];
}

export type CatalogKind = 'occasions' | 'styles';
export interface CatalogRow extends SqlRow { id: number; code: string; label_vi: string; label_en: string }
export interface TemplateMetadata extends SqlRow {
  id: string;
  code: string;
  name: string;
  occasion_id: number | null;
  style_id: number | null;
}
export interface TemplateRow extends TemplateMetadata { created_at: Date }
export interface TemplateCursor { createdAt: string; id: string }
export interface CatalogRepository {
  list(kind: CatalogKind): Promise<CatalogRow[]>;
  listTemplates(limit: number, cursor?: TemplateCursor): Promise<TemplateRow[]>;
  findTemplate(id: string): Promise<TemplateMetadata | undefined>;
}
export interface CatalogService {
  list(kind: CatalogKind): Promise<CatalogRow[]>;
  listTemplates(limit: number, cursor?: string): Promise<{ data: TemplateMetadata[]; meta: { next_cursor: string | null } }>;
  findTemplate(id: string): Promise<TemplateMetadata | undefined>;
}

export interface Migration { name: string; sql: string; checksum: string }
export type OutboxPayload = Record<string, unknown>;
export interface OutboxInput { type: string; aggregateId: string; deduplicationKey: string; payload?: OutboxPayload }
export interface OutboxRow extends SqlRow { id: string; type: string; status: string; safe_payload: OutboxPayload }
export type OutboxHandlers = Readonly<Record<string, (client: QueryClient, payload: OutboxPayload) => Promise<void>>>;
export interface QueueJob { getState(): Promise<string>; remove(): Promise<void> }
export interface QueuePort {
  getJob(id: string): Promise<QueueJob | undefined>;
  add(name: string, data: { id: string }, options: { jobId: string }): Promise<unknown>;
}
