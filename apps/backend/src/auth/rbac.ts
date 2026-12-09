import type { RequestHandler } from 'express';
import type { Role, User } from '@eenv/shared';
import { HttpError } from '../http/errors.js';

const unauthenticated = (): HttpError =>
  new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.');

/** The signed-in user of a route mounted behind requireAuth. */
export function currentUser(user: User | undefined): User {
  if (!user) throw unauthenticated();
  return user;
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) throw unauthenticated();
  next();
};

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthenticated();
    if (req.user.role !== role) {
      throw new HttpError(403, 'FORBIDDEN', `Action réservée au rôle ${role}.`);
    }
    next();
  };
}
