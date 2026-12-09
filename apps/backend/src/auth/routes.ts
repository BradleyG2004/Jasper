/** /api/auth/* — mounted behind the csrf and session middlewares, before requireAuth. */
import { Router } from 'express';
import {
  changePasswordSchema,
  loginSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
} from '@eenv/shared/auth';
import { HttpError } from '../http/errors.js';
import type { AuthProvider } from './provider.js';
import { requireAuth } from './rbac.js';
import { clearSessionCookie, setSessionCookie } from './session.js';

export function authRouter(provider: AuthProvider): Router {
  const router = Router();

  router.post('/auth/signup', async (req, res) => {
    res.status(201).json(await provider.signup(signupSchema.parse(req.body)));
  });

  router.post('/auth/verify-email', async (req, res) => {
    const { token } = verifyEmailSchema.parse(req.body);
    res.json(await provider.verifyEmail(token));
  });

  router.post('/auth/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const session = await provider.login(email, password, {
      ip: req.ip ?? '',
      userAgent: req.get('User-Agent') ?? '',
    });
    // A fresh id at each login: a session id known before login is worthless after it.
    if (req.sessionId) await provider.logout(req.sessionId);
    setSessionCookie(res, session.id);
    res.json(session.user);
  });

  router.post('/auth/logout', async (req, res) => {
    if (req.sessionId) await provider.logout(req.sessionId);
    clearSessionCookie(res);
    res.status(204).end();
  });

  // Same answer whether the email exists or not: the form reveals no account.
  router.post('/auth/request-password-reset', async (req, res) => {
    await provider.requestPasswordReset(requestPasswordResetSchema.parse(req.body).email);
    res.status(200).end();
  });

  router.post('/auth/reset-password', async (req, res) => {
    const { token, password } = resetPasswordSchema.parse(req.body);
    await provider.resetPassword(token, password);
    res.status(200).end();
  });

  router.post('/auth/change-password', requireAuth, async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    if (!req.sessionId) throw new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.');
    await provider.changePassword(req.sessionId, currentPassword, newPassword);
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json(req.user);
  });

  return router;
}
