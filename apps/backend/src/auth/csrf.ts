/**
 * Double-submit CSRF guard. Every response carries a readable `eenv_csrf` cookie; every
 * mutation must echo it in the X-CSRF-Token header. A cross-site page can make the browser
 * send the cookie but cannot read it, so it cannot forge the header. Applies to login and
 * sign-up too (no login CSRF): the UI gets its token from its first GET /api/auth/me.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { HttpError } from '../http/errors.js';

export const CSRF_COOKIE = 'eenv_csrf';
export const CSRF_HEADER = 'X-CSRF-Token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export const csrf: RequestHandler = (req, res, next) => {
  const raw = (req.cookies as Record<string, unknown>)[CSRF_COOKIE];
  const cookie = typeof raw === 'string' && TOKEN.test(raw) ? raw : undefined;
  if (cookie === undefined) {
    const token = randomBytes(32).toString('base64url');
    res.cookie(CSRF_COOKIE, token, { secure: true, sameSite: 'lax', path: '/' });
  }
  if (!SAFE_METHODS.has(req.method)) {
    const header = req.get(CSRF_HEADER);
    if (cookie === undefined || header === undefined || !sameToken(header, cookie)) {
      throw new HttpError(
        403,
        'CSRF_INVALID',
        'Jeton CSRF manquant ou invalide : recharge la page.',
      );
    }
  }
  next();
};
