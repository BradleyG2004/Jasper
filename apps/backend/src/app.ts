import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { AuthProvider } from './auth/AuthProvider.js';
import { authenticate } from './auth/middleware.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { healthRouter } from './modules/health.routes.js';
import { readOnlyApiRouter } from './modules/readOnlyApi.routes.js';

export interface AppDeps {
  pool: Pool;
  logger: Logger;
  authProvider: AuthProvider;
}

export function createApp({ pool, logger, authProvider }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  app.use(express.json());

  app.use(healthRouter(pool)); // public, no auth

  const api = express.Router();
  api.use(authenticate(authProvider));
  api.use(readOnlyApiRouter(pool));
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
