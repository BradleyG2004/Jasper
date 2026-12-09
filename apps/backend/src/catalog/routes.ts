/**
 * Application catalog: everyone reads, valideurs write. GET /api/applications itself stays in
 * the read-only API. Mounted behind requireAuth.
 */
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import {
  applicationCodeSchema,
  applicationInputSchema,
  applicationUpdateSchema,
  versionInputSchema,
} from '@eenv/shared/reservations';
import { currentUser, requireRole } from '../auth/rbac.js';
import type { WorkflowHooks } from '../notifications.js';
import {
  createApplication,
  deactivateApplication,
  updateApplication,
} from './applications.service.js';
import {
  createVersion,
  deprecateVersion,
  listVersions,
  updateVersion,
} from './versions.service.js';

export interface CatalogDeps {
  pool: Pool;
  hooks: WorkflowHooks;
}

const appParams = z.object({ code: applicationCodeSchema });
const versionParams = appParams.extend({ id: z.uuid() });

export function catalogRouter({ pool, hooks }: CatalogDeps): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');

  router.post('/applications', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const application = await createApplication(
      pool,
      actor,
      applicationInputSchema.parse(req.body),
    );
    await hooks.onCatalogChanged({ actor, summary: `Application ${application.code} ajoutée` });
    res.status(201).json(application);
  });

  router.patch('/applications/:code', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const { code } = appParams.parse(req.params);
    const application = await updateApplication(
      pool,
      actor,
      code,
      applicationUpdateSchema.parse(req.body),
    );
    await hooks.onCatalogChanged({ actor, summary: `Application ${code} modifiée` });
    res.json(application);
  });

  router.post('/applications/:code/deactivate', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const { code } = appParams.parse(req.params);
    const { application, changed } = await deactivateApplication(pool, actor, code);
    if (changed) await hooks.onCatalogChanged({ actor, summary: `Application ${code} désactivée` });
    res.json(application);
  });

  router.get('/applications/:code/versions', async (req, res) => {
    const { code } = appParams.parse(req.params);
    res.json(await listVersions(pool, code));
  });

  router.post('/applications/:code/versions', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const { code } = appParams.parse(req.params);
    const version = await createVersion(pool, actor, code, versionInputSchema.parse(req.body));
    await hooks.onCatalogChanged({
      actor,
      summary: `Version ${version.versionLabel} ajoutée à ${code}`,
    });
    res.status(201).json(version);
  });

  router.patch('/applications/:code/versions/:id', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const { code, id } = versionParams.parse(req.params);
    const version = await updateVersion(pool, actor, code, id, versionInputSchema.parse(req.body));
    await hooks.onCatalogChanged({
      actor,
      summary: `Version ${version.versionLabel} de ${code} modifiée`,
    });
    res.json(version);
  });

  router.post('/applications/:code/versions/:id/deprecate', valideurOnly, async (req, res) => {
    const actor = currentUser(req.user);
    const { code, id } = versionParams.parse(req.params);
    const { version, changed } = await deprecateVersion(pool, actor, code, id);
    if (changed) {
      await hooks.onCatalogChanged({
        actor,
        summary: `Version ${version.versionLabel} de ${code} dépréciée`,
      });
    }
    res.json(version);
  });

  return router;
}
