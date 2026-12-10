/** POST /api/occupations, PATCH /api/occupations/:id — valideurs (calendar or Jasper draft). */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { occupationCreateSchema, occupationPatchSchema } from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../../auth/rbac.js';
import { createOccupation, updateOccupation } from './occupations.service.js';

const idParam = z.object({ id: z.uuid() });

export function occupationsRouter({ pool }: { pool: Pool }): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');
  router.post('/occupations', valideurOnly, async (req, res) => {
    const input = occupationCreateSchema.parse(req.body);
    res.status(201).json(await createOccupation(pool, currentUser(req.user), input));
  });
  router.patch('/occupations/:id', valideurOnly, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const change = occupationPatchSchema.parse(req.body);
    res.json(await updateOccupation(pool, currentUser(req.user), id, change));
  });
  return router;
}
