/**
 * Environments, their P@ releases, deployed application versions and vacations: everyone reads,
 * valideurs write. GET /api/environments
 * itself stays in the read-only API. Mounted behind requireAuth.
 */
import express, { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import {
  deploymentInputSchema,
  envCodeSchema,
  environmentInputSchema,
  environmentUpdateSchema,
  daySchema,
  releaseInputSchema,
  vacationInputSchema,
} from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../auth/rbac.js';
import { listReleases } from '../modules/environments/environments.repository.js';
import {
  addVacation,
  deleteVacation,
  listVacations,
} from '../modules/vacations/vacations.service.js';
import { reviewImport } from '../csv/review.js';
import { HttpError } from '../http/errors.js';
import { addDeployment, deleteDeployment, listDeployments } from './deployments.service.js';
import { planningTemplate, planPlanning } from './planning.js';
import {
  addRelease,
  createEnvironment,
  deleteRelease,
  setEnvironmentActive,
  updateEnvironment,
} from './service.js';

const envParams = z.object({ code: envCodeSchema });
const releaseParams = z.object({ id: z.uuid() });
const vacationQuery = z.object({ from: daySchema.optional(), to: daySchema.optional() });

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

  router.get('/env-releases/template', valideurOnly, async (_req, res) => {
    res
      .attachment('planning-versions.xlsx')
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(await planningTemplate(pool));
  });

  // The file is the raw body, .xlsx or CSV whatever its declared type (Windows calls a CSV
  // application/vnd.ms-excel): the content decides.
  const fileBody = express.raw({ type: () => true, limit: '2mb' });
  router.post('/env-releases/import', valideurOnly, fileBody, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'EMPTY_FILE', 'Fichier vide.');
    }
    const bytes = req.body;
    await reviewImport(req, res, pool, () => planPlanning(pool, currentUser(req.user), bytes));
  });

  router.delete('/env-releases/:id', valideurOnly, async (req, res) => {
    const { id } = releaseParams.parse(req.params);
    await deleteRelease(pool, currentUser(req.user), id);
    res.status(204).end();
  });

  router.get('/environments/:code/deployments', async (req, res) => {
    const { code } = envParams.parse(req.params);
    res.json(await listDeployments(pool, code));
  });

  router.post('/environments/:code/deployments', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    const input = deploymentInputSchema.parse(req.body);
    res.status(201).json(await addDeployment(pool, currentUser(req.user), code, input));
  });

  router.delete('/env-deployments/:id', valideurOnly, async (req, res) => {
    const { id } = releaseParams.parse(req.params);
    await deleteDeployment(pool, currentUser(req.user), id);
    res.status(204).end();
  });

  router.get('/env-vacations', async (req, res) => {
    res.json(await listVacations(pool, vacationQuery.parse(req.query)));
  });

  router.get('/environments/:code/vacations', async (req, res) => {
    const { code } = envParams.parse(req.params);
    res.json(await listVacations(pool, { envCode: code }));
  });

  router.post('/environments/:code/vacations', valideurOnly, async (req, res) => {
    const { code } = envParams.parse(req.params);
    const input = vacationInputSchema.parse(req.body);
    res.status(201).json(await addVacation(pool, currentUser(req.user), code, input));
  });

  router.delete('/env-vacations/:id', valideurOnly, async (req, res) => {
    const { id } = releaseParams.parse(req.params);
    await deleteVacation(pool, currentUser(req.user), id);
    res.status(204).end();
  });

  return router;
}
