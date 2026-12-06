import type { FastifyRequest } from 'fastify';
import type { Identity } from './auth.js';

export type OwnedResource = { user_id: string };
export type AuthorizationHook = (request: FastifyRequest) => Promise<void>;
export interface Authorization {
  authenticated: AuthorizationHook;
  optional: AuthorizationHook;
  capability(name: string): AuthorizationHook;
  owner(loader: (request: FastifyRequest, userId: string) => Promise<OwnedResource | undefined>): AuthorizationHook;
}
declare module 'fastify' {
  interface FastifyRequest { identity: Identity | null; ownedResource: OwnedResource | null }
  interface FastifyInstance { authorization: Authorization }
}
