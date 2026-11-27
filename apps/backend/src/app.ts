import express, { type Express } from 'express';
import type { Pool } from 'mysql2/promise';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { AuthProvider } from './auth/AuthProvider.js';
import { authenticate } from './auth/middleware.js';
import { errorHandler, notFoundHandler } from './http/errors.js';

export interface AppDeps {
  pool: Pool;
  logger: Logger;
  authProvider: AuthProvider;
}

export function createApp({ logger, authProvider }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  app.use(express.json());

  const api = express.Router();
  api.use(authenticate(authProvider));
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
