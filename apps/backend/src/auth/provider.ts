import type { User } from '@eenv/shared';
import type { SignupInput } from '@eenv/shared/auth';

export interface RequestContext {
  ip: string;
  userAgent: string;
}

export interface Session {
  id: string;
  user: User;
  expiresAt: Date;
}

/** Sessions slide: each activity pushes the expiry 12 h further. */
export const SESSION_TTL_MS = 12 * 3_600_000;

/**
 * Authentication backend. LocalAuthProvider (email + password) is the V1 implementation;
 * see docs/auth.md for what an Entra ID implementation would keep and drop.
 * Failures throw HttpError with the status the route should answer.
 */
export interface AuthProvider {
  readonly name: string;
  signup(input: SignupInput): Promise<User>;
  verifyEmail(token: string): Promise<User>;
  login(email: string, password: string, ctx: RequestContext): Promise<Session>;
  logout(sessionId: string): Promise<void>;
  /** Resolves the same way whether the email exists or not. */
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, newPassword: string): Promise<void>;
  /** Changes the password of the session's user and signs out their other sessions. */
  changePassword(sessionId: string, currentPassword: string, newPassword: string): Promise<void>;
  getUserBySession(sessionId: string): Promise<User | null>;
}
