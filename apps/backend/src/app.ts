import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import { csrf } from './auth/csrf.js';
import type { AuthProvider } from './auth/provider.js';
import { requireAuth } from './auth/rbac.js';
import { rolePromotionsRouter } from './auth/role-promotions/routes.js';
import { authRouter } from './auth/routes.js';
import { session } from './auth/session.js';
import { catalogRouter } from './catalog/routes.js';
import { csvRouter } from './csv/routes.js';
import { dashboardRouter } from './dashboard/routes.js';
import type { EmailNotifier } from './email.js';
import { environmentsRouter } from './environments/routes.js';
import { requestOptionsRouter } from './modules/requestOptions/requestOptions.js';
import { historyRouter } from './history/routes.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import type { LLMProvider } from './jasper/llm.js';
import { jasperRouter } from './jasper/route.js';
import { healthRouter } from './modules/health.routes.js';
import { occupationsRouter } from './modules/occupations/occupations.routes.js';
import { readOnlyApiRouter } from './modules/readOnlyApi.routes.js';
import type { WorkflowHooks } from './notifications.js';
import { reservationsRouter } from './reservations/routes.js';

export interface AppDeps {
  pool: Pool;
  logger: Logger;
  authProvider: AuthProvider;
  llmProvider: LLMProvider;
  notifier: EmailNotifier;
  /** Reservation and catalog signals (mails until iteration 7 adds more). */
  hooks: WorkflowHooks;
  /** Signs the session cookie. */
  sessionSecret: string;
  /** Built front end to serve (production), same origin as the API. */
  staticDir?: string;
}

export function createApp({
  pool,
  logger,
  authProvider,
  llmProvider,
  notifier,
  hooks,
  sessionSecret,
  staticDir,
}: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  app.use(express.json());
  app.use(cookieParser(sessionSecret));

  app.use(healthRouter(pool)); // public, no auth

  const api = express.Router();
  api.use(csrf);
  api.use(session(authProvider));
  api.use(authRouter(authProvider)); // sign-up, login, reset: reachable anonymously
  api.use(requireAuth); // everything below needs a signed-in user
  api.use(readOnlyApiRouter(pool));
  api.use(occupationsRouter({ pool }));
  api.use(jasperRouter({ pool, provider: llmProvider, logger }));
  api.use(rolePromotionsRouter({ pool, notifier }));
  api.use(catalogRouter({ pool, hooks }));
  api.use(reservationsRouter({ pool, hooks }));
  api.use(csvRouter({ pool }));
  api.use(environmentsRouter({ pool }));
  api.use(requestOptionsRouter({ pool }));
  api.use(dashboardRouter({ pool }));
  api.use(historyRouter({ pool }));
  app.use('/api', api);

  // Same origin as the API: the session and CSRF cookies stay first-party.
  if (staticDir) {
    app.use(express.static(staticDir));
    // Client-side routes (/reservations/mine...) all load the single page.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(join(staticDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
