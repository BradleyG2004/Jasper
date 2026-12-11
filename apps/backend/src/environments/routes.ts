/**
 * Environments and their P@ releases: everyone reads, valideurs write. GET /api/environments
 * itself stays in the read-only API. Mounted behind requireAuth.
 */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import {
  envCodeSchema,
  environmentInputSchema,
  environmentUpdateSchema,
  releaseInputSchema,
} from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../auth/rbac.js';
import { listReleases } from '../modules/environments/environments.repository.js';
import {
  addRelease,
  createEnvironment,
  deleteRelease,
  setEnvironmentActive,
  updateEnvironment,
} from './service.js';

const envParams = z.object({ code: envCodeSchema });
const releaseParams = z.object({ id: z.uuid() });

export function environmentsRouter({ pool }: { pool: Pool }): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');

  router.post('/environments', valideurOnly, async (req, res) => {
    const environment = await createEnvironment(
      pool,
      currentUser(req.user),
      environmentInputSchema.parse(req.body),
    );
    res.status(201).json(environment);
  });

  router.patch('/environments/:code', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    res.json(
      await updateEnvironment(
        pool,
        currentUser(req.user),
        code,
        environmentUpdateSchema.parse(req.body),
      ),
    );
  });

  router.post('/environments/:code/deactivate', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    const { environment } = await setEnvironmentActive(pool, currentUser(req.user), code, false);
    res.json(environment);
  });

  router.post('/environments/:code/reactivate', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    const { environment } = await setEnvironmentActive(pool, currentUser(req.user), code, true);
    res.json(environment);
  });

  router.get('/env-releases', async (_req, res) => {
    res.json(await listReleases(pool));
  });

  router.post('/environments/:code/releases', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    const release = await addRelease(
      pool,
      currentUser(req.user),
      code,
      releaseInputSchema.parse(req.body),
    );
    res.status(201).json(release);
  });

  router.delete('/env-releases/:id', valideurOnly, async (req, res) => {
    const { id } = releaseParams.parse(req.params);
    await deleteRelease(pool, currentUser(req.user), id);
    res.status(204).end();
  });

  return router;
}
