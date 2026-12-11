/** GET /api/dashboard: figures of the dashboard page. Mounted behind requireAuth. */
import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { currentUser } from '../auth/rbac.js';
import { parisDate } from '../jasper/prompts.js';
import { listEnvironments, listReleases } from '../modules/environments/environments.repository.js';
import { listOccupations } from '../modules/occupations/occupations.repository.js';
import { computeDashboard } from './compute.js';

const DAY_MS = 86_400_000;
/** Look-ahead of alerts and free environments (ResENV: 14 days). */
const HORIZON_DAYS = 14;

const querySchema = z.object({
  days: z.coerce.number().int().min(7).max(180).default(30),
});

export function dashboardRouter({ pool }: { pool: Pool }): Router {
  const router = Router();

  router.get('/dashboard', async (req, res) => {
    const user = currentUser(req.user);
    const { days } = querySchema.parse(req.query);
    const now = new Date();
    const today = parisDate(now);
    const from = new Date(`${today}T00:00:00Z`);
    const to = new Date(from.getTime() + Math.max(days, HORIZON_DAYS) * DAY_MS);

    const mine = user.role !== 'valideur';
    const [[pending]] = await pool.query<(RowDataPacket & { n: number })[]>(
      `SELECT COUNT(*) AS n FROM eenv_reservation_requests
        WHERE status = 'pending'${mine ? ' AND demandeur_id = ?' : ''}`,
      mine ? [user.id] : [],
    );
    const [environments, occupations, releases] = await Promise.all([
      listEnvironments(pool, now),
      listOccupations(pool, { from, to }),
      listReleases(pool),
    ]);
    res.json(
      computeDashboard({
        today,
        days,
        horizonDays: HORIZON_DAYS,
        environments,
        occupations,
        releases,
        pendingReservations: pending?.n ?? 0,
      }),
    );
  });

  return router;
}
