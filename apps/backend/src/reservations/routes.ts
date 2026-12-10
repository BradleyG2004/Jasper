/**
 * /api/reservation-requests — a demandeur asks for an environment, a valideur decides.
 * Mounted behind requireAuth. Hooks run once the transaction has committed.
 */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { reasonSchema } from '@eenv/shared/auth';
import {
  approveReservationSchema,
  createReservationSchema,
  suggestEnvSchema,
} from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../auth/rbac.js';
import type { WorkflowHooks } from '../notifications.js';
import {
  approveReservation,
  cancelReservation,
  createReservation,
  getReservation,
  listReservations,
  rejectReservation,
} from './service.js';
import { dayPeriod, suggestEnvironments } from './suggest.js';

export interface ReservationDeps {
  pool: Pool;
  hooks: WorkflowHooks;
}

const idParam = z.object({ id: z.uuid() });
const listQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export function reservationsRouter({ pool, hooks }: ReservationDeps): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');

  // A valideur books directly with POST /occupations: no request to approve themselves.
  router.post('/reservation-requests', requireRole('demandeur'), async (req, res) => {
    const actor = currentUser(req.user);
    const created = await createReservation(pool, actor, createReservationSchema.parse(req.body));
    await hooks.onReservationCreated(created.reservation);
    res.status(201).json(created);
  });

  /** A demandeur gets their own requests only, even without `mine=true`. */
  router.get('/reservation-requests', async (req, res) => {
    res.json(await listReservations(pool, currentUser(req.user), listQuery.parse(req.query)));
  });

  // Before /:id, which would otherwise capture "suggest-env".
  router.get('/reservation-requests/suggest-env', async (req, res) => {
    // ?start=YYYY-MM-DD&end=YYYY-MM-DD, both days included.
    const { startDate, endDate } = suggestEnvSchema.parse({
      startDate: req.query.start,
      endDate: req.query.end,
    });
    res.json(await suggestEnvironments(pool, dayPeriod(startDate, endDate)));
  });

  router.get('/reservation-requests/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await getReservation(pool, currentUser(req.user), id));
  });

  router.post('/reservation-requests/:id/cancel', async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json(await cancelReservation(pool, currentUser(req.user), id));
  });

  router.post('/reservation-requests/:id/approve', valideurOnly, async (req, res) => {
    const decider = currentUser(req.user);
    const { id } = idParam.parse(req.params);
    const reservation = await approveReservation(
      pool,
      decider,
      id,
      approveReservationSchema.parse(req.body ?? {}),
    );
    await hooks.onReservationDecided(reservation, decider);
    res.json(reservation);
  });

  router.post('/reservation-requests/:id/reject', valideurOnly, async (req, res) => {
    const decider = currentUser(req.user);
    const { id } = idParam.parse(req.params);
    const { reason } = z.object({ reason: reasonSchema }).parse(req.body);
    const reservation = await rejectReservation(pool, decider, id, reason);
    await hooks.onReservationDecided(reservation, decider);
    res.json(reservation);
  });

  return router;
}
