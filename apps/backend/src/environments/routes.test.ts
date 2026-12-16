import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import type {
  AuditPage,
  DashboardResponse,
  Environment,
  EnvDeployment,
  EnvRelease,
  EnvVacation,
  CreateReservationResponse,
  Occupation,
} from '@eenv/shared';
import { openTestDb, seedTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../testing/http.js';

const DEMANDEUR = 'alice.martin@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('environments, releases, dashboard and history', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;
  let demandeur: TestClient;
  let valideur: TestClient;

  before(async () => {
    pool = await openTestDb();
    app = await startTestApp(pool);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });
  beforeEach(async () => {
    await wipeAuthTables(pool);
    await seedTestDb();
    demandeur = await signedInClient(app, pool, DEMANDEUR);
    valideur = await signedInClient(app, pool, VALIDEUR, 'valideur');
  });

  void it('lists environments with their capacity and P@ releases from the Excel', async () => {
    const res = await demandeur.get('/api/environments');
    assert.equal(res.status, 200);
    const envs = res.body as Environment[];
    const ctpm = envs.find((e) => e.code === 'CTPM');
    assert.ok(ctpm);
    assert.deepEqual(
      [ctpm.capacityMode, ctpm.maxConcurrent],
      ['shared', 5],
      'provisional capacity: 5 utilisations',
    );
    assert.equal(ctpm.currentRelease?.releaseLabel, '4.46');
    const releases = (await demandeur.get('/api/env-releases')).body as EnvRelease[];
    assert.ok(releases.some((r) => r.envCode === 'FTPM' && r.releaseLabel === '4.35'));
  });

  void it('lets only valideurs create, edit, deactivate and restore an environment', async () => {
    const input = { code: 'rec2', label: 'Recette 2', capacityMode: 'shared', maxConcurrent: 3 };
    assert.equal((await demandeur.post('/api/environments', input)).status, 403);

    const created = await valideur.post('/api/environments', input);
    assert.equal(created.status, 201);
    const rec2 = created.body as Environment;
    assert.deepEqual(
      { code: rec2.code, mode: rec2.capacityMode, max: rec2.maxConcurrent, active: rec2.isActive },
      { code: 'REC2', mode: 'shared', max: 3, active: true },
    );
    assert.equal(
      errorCode((await valideur.post('/api/environments', input)).body),
      'ENVIRONMENT_EXISTS',
    );

    const exclusive = await valideur.patch('/api/environments/REC2', {
      label: 'Recette 2',
      capacityMode: 'exclusive',
      maxConcurrent: 4,
    });
    assert.equal(exclusive.status, 400, 'an exclusive environment holds one campaign');

    const edited = await valideur.patch('/api/environments/REC2', {
      label: 'Recette bis',
      capacityMode: 'exclusive',
      maxConcurrent: '',
    });
    assert.equal(edited.status, 200);
    assert.equal((edited.body as Environment).capacityMode, 'exclusive');
    assert.equal((edited.body as Environment).maxConcurrent, null);

    const off = await valideur.post('/api/environments/REC2/deactivate');
    assert.equal((off.body as Environment).isActive, false);
    const on = await valideur.post('/api/environments/REC2/reactivate');
    assert.equal((on.body as Environment).isActive, true);
    assert.equal((await valideur.patch('/api/environments/NOPE', { label: 'xx' })).status, 404);
  });

  void it('deactivates only without pending requests, keeping its campaigns editable', async () => {
    const campaign = (
      await valideur.post('/api/occupations', {
        envCode: 'FORM',
        typeCode: 'intervention',
        startDate: '2030-12-01',
        endDate: '2030-12-02',
        title: 'Préparation FORM',
      })
    ).body as Occupation;
    const { reservation: request } = (
      await demandeur.post('/api/reservation-requests', {
        projectName: 'Recette FORM',
        teamName: 'Intégration',
        testType: 'Recette fonctionnelle',
        envCode: 'FORM',
        startDate: '2030-12-15',
        endDate: '2030-12-18',
      })
    ).body as CreateReservationResponse;

    const refused = await valideur.post('/api/environments/FORM/deactivate');
    assert.equal(errorCode(refused.body), 'ENVIRONMENT_HAS_PENDING');

    // A request left on an inactive environment (deactivated before this rule) cannot be approved.
    await pool.query("UPDATE eenv_environments SET is_active = 0 WHERE code = 'FORM'");
    const approve = await valideur.post(`/api/reservation-requests/${request.id}/approve`);
    assert.equal(errorCode(approve.body), 'ENVIRONMENT_INACTIVE');
    await pool.query("UPDATE eenv_environments SET is_active = 1 WHERE code = 'FORM'");

    const reason = { reason: 'Environnement retiré du planning.' };
    await valideur.post(`/api/reservation-requests/${request.id}/reject`, reason);
    assert.equal((await valideur.post('/api/environments/FORM/deactivate')).status, 200);

    const renamed = await valideur.patch(`/api/occupations/${campaign.id}`, { title: 'Renommée' });
    assert.equal(renamed.status, 200, 'a campaign on a deactivated environment stays editable');
    const cancelled = await valideur.patch(`/api/occupations/${campaign.id}`, {
      status: 'cancelled',
    });
    assert.equal(cancelled.status, 200);
    const revived = await valideur.patch(`/api/occupations/${campaign.id}`, { status: 'active' });
    assert.equal(errorCode(revived.body), 'UNKNOWN_ENVIRONMENT', 'no ghost campaign');
    const created = await valideur.post('/api/occupations', {
      envCode: 'FORM',
      typeCode: 'intervention',
      startDate: '2030-12-05',
      endDate: '2030-12-05',
      title: 'Nouvelle',
    });
    assert.equal(errorCode(created.body), 'UNKNOWN_ENVIRONMENT');
  });

  void it('never books PROD: no request, no utilisation, interventions only', async () => {
    const request = await demandeur.post('/api/reservation-requests', {
      projectName: 'Recette PROD',
      teamName: 'Intégration',
      testType: 'Recette fonctionnelle',
      envCode: 'PROD',
      startDate: '2030-12-15',
      endDate: '2030-12-18',
    });
    assert.equal(errorCode(request.body), 'PROD_NOT_BOOKABLE');
    const campaign = {
      envCode: 'PROD',
      startDate: '2030-12-15',
      endDate: '2030-12-15',
      title: 'MEP',
      requesterUpn: 'dev@example.com',
    };
    const utilisation = await valideur.post('/api/occupations', {
      ...campaign,
      typeCode: 'utilisation',
    });
    assert.equal(errorCode(utilisation.body), 'PROD_NOT_BOOKABLE');
    const intervention = await valideur.post('/api/occupations', {
      ...campaign,
      typeCode: 'intervention',
    });
    assert.equal(intervention.status, 201);
  });

  void it('adds and removes a P@ release, refusing duplicates', async () => {
    const body = { releaseLabel: '4.47', installedOn: '2027-03-01' };
    assert.equal((await demandeur.post('/api/environments/PERF/releases', body)).status, 403);
    const created = await valideur.post('/api/environments/PERF/releases', body);
    assert.equal(created.status, 201);
    const perf = ((await valideur.get('/api/environments')).body as Environment[]).find(
      (e) => e.code === 'PERF',
    );
    assert.equal(perf?.nextRelease?.releaseLabel, '4.47');
    assert.equal(
      errorCode((await valideur.post('/api/environments/PERF/releases', body)).body),
      'RELEASE_EXISTS',
    );
    const id = (created.body as EnvRelease).id;
    assert.equal((await demandeur.delete(`/api/env-releases/${id}`)).status, 403);
    assert.equal((await valideur.delete(`/api/env-releases/${id}`)).status, 204);
    assert.equal((await valideur.delete(`/api/env-releases/${id}`)).status, 404);
  });

  void it('records deployed versions as a history, valideurs only', async () => {
    const versions = (await demandeur.get('/api/applications/PLEIADE-GD/versions')).body as {
      id: string;
    }[];
    const [older, newer] = versions;
    assert.ok(older && newer);
    const deploy = (versionId: string, deployedOn: string) =>
      valideur.post('/api/environments/CTPM/deployments', {
        applicationCode: 'PLEIADE-GD',
        versionId,
        deployedOn,
      });
    const body = { applicationCode: 'PLEIADE-GD', versionId: older.id, deployedOn: '2026-10-01' };
    assert.equal((await demandeur.post('/api/environments/CTPM/deployments', body)).status, 403);
    assert.equal((await deploy(older.id, '2026-10-01')).status, 201);
    const latest = await deploy(newer.id, '2026-12-01');
    assert.equal(latest.status, 201);
    const history = (await demandeur.get('/api/environments/CTPM/deployments'))
      .body as EnvDeployment[];
    assert.deepEqual(
      history.map((d) => [d.deployedOn, d.versionId]),
      [
        ['2026-12-01', newer.id],
        ['2026-10-01', older.id],
      ],
      'latest first: the first row is the current version',
    );
    const foreign = (await demandeur.get('/api/applications/PLEIADE-GI/versions')).body as {
      id: string;
    }[];
    assert.equal((await deploy(foreign[0]?.id ?? '', '2026-12-02')).status, 400);
    const { id } = latest.body as EnvDeployment;
    assert.equal((await demandeur.delete(`/api/env-deployments/${id}`)).status, 403);
    assert.equal((await valideur.delete(`/api/env-deployments/${id}`)).status, 204);
  });

  void it('records vacations that never block the environment, valideurs only', async () => {
    const body = {
      startDate: '2027-04-05',
      endDate: '2027-04-09',
      reason: 'Vacations batch avril',
    };
    assert.equal((await demandeur.post('/api/environments/PERF/vacations', body)).status, 403);
    const refused = await valideur.post('/api/environments/PERF/vacations', {
      ...body,
      endDate: '2027-04-01',
    });
    assert.equal(errorCode(refused.body), 'VALIDATION_ERROR');
    const created = await valideur.post('/api/environments/PERF/vacations', body);
    assert.equal(created.status, 201);
    const vacation = created.body as EnvVacation;
    assert.deepEqual(
      [vacation.envCode, vacation.startDate, vacation.endDate],
      ['PERF', '2027-04-05', '2027-04-09'],
    );

    const inRange = (await demandeur.get('/api/env-vacations?from=2027-04-09&to=2027-04-30'))
      .body as EnvVacation[];
    assert.deepEqual(
      inRange.map((v) => v.id),
      [vacation.id],
    );
    const before = (await demandeur.get('/api/env-vacations?from=2027-03-01&to=2027-04-04'))
      .body as EnvVacation[];
    assert.equal(before.length, 0);

    const booked = await valideur.post('/api/occupations', {
      envCode: 'PERF',
      typeCode: 'utilisation',
      startDate: '2027-04-06',
      endDate: '2027-04-07',
      title: 'Tir pendant vacations',
      requesterUpn: 'dev@example.com',
    });
    assert.equal(booked.status, 201, 'a vacation leaves the environment available');

    assert.equal((await demandeur.delete(`/api/env-vacations/${vacation.id}`)).status, 403);
    assert.equal((await valideur.delete(`/api/env-vacations/${vacation.id}`)).status, 204);
    assert.equal((await valideur.delete(`/api/env-vacations/${vacation.id}`)).status, 404);
  });

  void it('serves the dashboard to everyone, counting pending requests by role', async () => {
    const res = await demandeur.get('/api/dashboard?days=30');
    assert.equal(res.status, 200);
    const dashboard = res.body as DashboardResponse;
    assert.equal(dashboard.days, 30);
    assert.ok(dashboard.occupancy.some((o) => o.envCode === 'CTPM' && o.currentRelease === '4.46'));
    assert.equal(dashboard.prodRelease.current?.releaseLabel !== undefined, true);
    assert.equal(dashboard.pendingReservations, 0);
    assert.equal((await demandeur.get('/api/dashboard?days=2')).status, 400);
  });

  void it('shows the history to valideurs only, with readable changes and paging', async () => {
    await valideur.post('/api/environments', { code: 'HIST', label: 'Historique' });
    await valideur.patch('/api/environments/HIST', { label: 'Historique 2' });
    assert.equal((await demandeur.get('/api/audit')).status, 403);

    const first = await valideur.get('/api/audit?entity=environment&limit=1');
    assert.equal(first.status, 200);
    const page = first.body as AuditPage;
    assert.equal(page.entries.length, 1);
    const [latest] = page.entries;
    assert.ok(latest);
    assert.equal(latest.entityLabel, 'HIST');
    assert.deepEqual(
      latest.changes.find((c) => c.field === 'label'),
      {
        field: 'label',
        before: 'Historique',
        after: 'Historique 2',
      },
    );
    assert.ok(page.nextCursor);
    const next = await valideur.get(
      `/api/audit?entity=environment&limit=1&before=${encodeURIComponent(page.nextCursor)}`,
    );
    const older = (next.body as AuditPage).entries;
    assert.equal(older[0]?.action, 'create');
    const searched = (await valideur.get('/api/audit?q=hist')).body as AuditPage;
    assert.equal(searched.entries.length, 2);
  });
});
