import type { Request } from 'express';
import type { Role } from '@eenv/shared';

export interface AuthUser {
  upn: string;
  role: Role;
}

/**
 * Resolves the caller of a request. Iteration 1 uses MockAuthProvider; Entra ID OIDC
 * (Phase 1b) will be another implementation of this same interface.
 */
export interface AuthProvider {
  readonly name: string;
  /** Returns the authenticated user, or null when the request is anonymous. */
  authenticate(req: Request): Promise<AuthUser | null>;
}
