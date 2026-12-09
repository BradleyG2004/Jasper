/** /api/reservation-requests — mounted behind requireAuth. */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { suggestEnvSchema } from '@eenv/shared/reservations';
import { dayPeriod, suggestEnvironments } from './suggest.js';

export interface ReservationDeps {
  pool: Pool;
}

export function reservationsRouter({ pool }: ReservationDeps): Router {
  const router = Router();

  router.get('/reservation-requests/suggest-env', async (req, res) => {
    // ?start=YYYY-MM-DD&end=YYYY-MM-DD, both days included.
    const { startDate, endDate } = suggestEnvSchema.parse({
      startDate: req.query.start,
      endDate: req.query.end,
    });
    res.json(await suggestEnvironments(pool, dayPeriod(startDate, endDate)));
  });

  return router;
}
