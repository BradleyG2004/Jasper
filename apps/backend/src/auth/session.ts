import type { CookieOptions, RequestHandler, Response } from 'express';
import type { User } from '@eenv/shared';
import { SESSION_TTL_MS, type AuthProvider } from './provider.js';

// `Express.Request` is the augmentation point exposed by @types/express-serve-static-core.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- required to merge into Express typings
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

export const SESSION_COOKIE = 'eenv_session';

const COOKIE_BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };

/** Sets the signed session cookie for another 12 h (sliding, like the server-side expiry). */
export function setSessionCookie(res: Response, sessionId: string): void {
  res.cookie(SESSION_COOKIE, sessionId, { ...COOKIE_BASE, signed: true, maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, COOKIE_BASE);
}

/**
 * Attaches `req.user` / `req.sessionId` when the request carries a valid session cookie.
 * Never rejects: anonymous requests go on, and requireAuth decides where they may go.
 */
export function session(provider: AuthProvider): RequestHandler {
  return async (req, res, next) => {
    // cookie-parser yields `false` for a cookie whose signature does not match.
    const raw = (req.signedCookies as Record<string, unknown>)[SESSION_COOKIE];
    const user = typeof raw === 'string' ? await provider.getUserBySession(raw) : null;
    if (user && typeof raw === 'string') {
      req.user = user;
      req.sessionId = raw;
      setSessionCookie(res, raw);
    } else if (raw !== undefined) {
      clearSessionCookie(res);
    }
    next();
  };
}
