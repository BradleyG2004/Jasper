import type { RequestHandler } from 'express';
import type { Role } from '@eenv/shared';
import { HttpError } from '../http/errors.js';

const unauthenticated = (): HttpError =>
  new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.');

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
