/** PATCH /api/occupations/:id — a valideur edits an occupation (calendar or Jasper draft). */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { occupationPatchSchema } from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../../auth/rbac.js';
import { updateOccupation } from './occupations.service.js';

const idParam = z.object({ id: z.uuid() });

export function occupationsRouter({ pool }: { pool: Pool }): Router {
  const router = Router();
  router.patch('/occupations/:id', requireRole('valideur'), async (req, res) => {
    const { id } = idParam.parse(req.params);
    const change = occupationPatchSchema.parse(req.body);
    res.json(await updateOccupation(pool, currentUser(req.user), id, change));
  });
  return router;
}
