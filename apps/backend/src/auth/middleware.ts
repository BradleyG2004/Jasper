import type { RequestHandler } from 'express';
import { HttpError } from '../http/errors.js';
import type { AuthProvider, AuthUser } from './AuthProvider.js';

// `Express.Request` is the augmentation point exposed by @types/express-serve-static-core.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- required to merge into Express typings
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Attaches `req.user` or rejects the request with 401. */
export function authenticate(provider: AuthProvider): RequestHandler {
  return async (req, _res, next) => {
    const user = await provider.authenticate(req);
    if (!user) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required');
    }
    req.user = user;
    next();
  };
}
