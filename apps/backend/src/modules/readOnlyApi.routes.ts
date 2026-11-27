import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { listApplications } from './applications/applications.repository.js';
import { listEnvironments } from './environments/environments.repository.js';
import { listOccupationTypes } from './occupationTypes/occupationTypes.repository.js';
import { parseOccupationQuery } from './occupations/occupations.query.js';
import { listOccupations } from './occupations/occupations.repository.js';

/** Read-only API (iteration 1). Mounted under /api, behind authentication. */
export function readOnlyApiRouter(pool: Pool): Router {
  const router = Router();

  router.get('/environments', async (_req, res) => {
    res.json(await listEnvironments(pool));
  });

  router.get('/applications', async (_req, res) => {
    res.json(await listApplications(pool));
  });

  router.get('/occupation-types', async (_req, res) => {
    res.json(await listOccupationTypes(pool));
  });

  router.get('/occupations', async (req, res) => {
    res.json(await listOccupations(pool, parseOccupationQuery(req.query)));
  });

  return router;
}
