import type { SqlRow } from '../types.js';

export interface SessionListQuery { limit?: string; cursor?: string }
export interface SessionMetadata extends SqlRow { id: string; current_session: boolean; created_at: Date; expires_at: Date }
