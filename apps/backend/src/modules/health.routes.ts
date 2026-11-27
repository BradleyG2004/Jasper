import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import type { HealthResponse } from '@eenv/shared';
import { isDbReachable } from '../db/pool.js';

export function healthRouter(pool: Pool): Router {
  const router = Router();
  router.get('/health', async (_req, res) => {
    const dbUp = await isDbReachable(pool);
    const body: HealthResponse = {
      status: dbUp ? 'ok' : 'degraded',
      db: dbUp ? 'up' : 'down',
      uptimeSeconds: Math.round(process.uptime()),
    };
    res.status(dbUp ? 200 : 503).json(body);
  });
  return router;
}
