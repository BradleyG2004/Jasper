import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Application, ApplicationVersion } from '@eenv/shared';
import { openTestDb, seedTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../testing/http.js';

const DEMANDEUR = 'alice.martin@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';
const OTHER_VALIDEUR = 'claire.v@malakoffhumanis.com';
const NEW_APP = {
  code: 'portail-rh',
  label: 'Portail RH',
  trigram: 'prh',
  description: 'Intranet',
};

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('application catalog', { skip: skipWithoutDb }, () => {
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
    await signedInClient(app, pool, OTHER_VALIDEUR, 'valideur');
    app.mails.sent.length = 0;
  });

  const catalogMails = () =>
    app.mails.sent.filter((m) => m.subject === 'Catalogue des applications modifié');

  void it('lets everyone read and only valideurs write', async () => {
    const versions = await demandeur.get('/api/applications/PLEIADE-GD/versions');
    assert.equal(versions.status, 200);
    assert.deepEqual(
      (versions.body as ApplicationVersion[]).map((v) => v.versionLabel),
      ['9.0', '8.3', '8.2'],
      'newest release first',
    );
    assert.equal((await demandeur.post('/api/applications', NEW_APP)).status, 403);
    assert.equal((await demandeur.patch('/api/applications/PLEIADE-GD', NEW_APP)).status, 403);
    assert.equal((await demandeur.post('/api/applications/PLEIADE-GD/deactivate')).status, 403);
    assert.equal(
      (await demandeur.post('/api/applications/PLEIADE-GD/versions', { versionLabel: '1' })).status,
      403,
    );
  });

  void it('creates, edits and deactivates an application, audited and signalled', async () => {
    const created = await valideur.post('/api/applications', NEW_APP);
    assert.equal(created.status, 201);
    assert.deepEqual(
      { ...(created.body as Application), id: undefined },
      {
        id: undefined,
        code: 'PORTAIL-RH',
        trigram: 'PRH',
        label: 'Portail RH',
        description: 'Intranet',
        isActive: true,
      },
    );
    assert.equal(
      errorCode((await valideur.post('/api/applications', NEW_APP)).body),
      'APPLICATION_EXISTS',
    );
    assert.equal((await valideur.post('/api/applications', { ...NEW_APP, code: 'x' })).status, 400);

    // PATCH replaces every editable field: the absent description is cleared.
    const edited = await valideur.patch('/api/applications/portail-rh', { label: 'Portail RH v2' });
    assert.equal(edited.status, 200);
    assert.equal((edited.body as Application).description, null);
    assert.equal((edited.body as Application).trigram, null);

    const off = await valideur.post('/api/applications/PORTAIL-RH/deactivate');
    assert.equal((off.body as Application).isActive, false);
    await valideur.post('/api/applications/PORTAIL-RH/deactivate'); // no-op, no extra signal
    const listed = (await demandeur.get('/api/applications')).body as Application[];
    assert.equal(listed.find((a) => a.code === 'PORTAIL-RH')?.isActive, false);

    assert.deepEqual(
      catalogMails().map((m) => [m.to, m.text.split(' (')[0]]),
      [
        [OTHER_VALIDEUR, 'Application PORTAIL-RH ajoutée'],
        [OTHER_VALIDEUR, 'Application PORTAIL-RH modifiée'],
        [OTHER_VALIDEUR, 'Application PORTAIL-RH désactivée'],
      ],
      'the acting valideur is not mailed',
    );
    const [audit] = await pool.query<RowDataPacket[]>(
      "SELECT action FROM eenv_audit_log WHERE entity_type = 'application' ORDER BY created_at",
    );
    assert.deepEqual(
      audit.map((row) => row.action as string),
      ['create', 'update', 'update'],
    );
  });

  void it('manages the versions of an application', async () => {
    const add = (versionLabel: string, releasedAt?: string) =>
      valideur.post('/api/applications/PLEIADE-GI/versions', { versionLabel, releasedAt });
    const created = await add('4.0', '2027-01-11');
    assert.equal(created.status, 201);
    const version = created.body as ApplicationVersion;
    assert.deepEqual(
      { ...version, id: undefined },
      {
        id: undefined,
        applicationCode: 'PLEIADE-GI',
        versionLabel: '4.0',
        releasedAt: '2027-01-11',
        isDeprecated: false,
      },
    );
    assert.equal(errorCode((await add('4.0')).body), 'VERSION_EXISTS');
    assert.equal((await add('')).status, 400);
    assert.equal(
      (await valideur.post('/api/applications/NOPE/versions', { versionLabel: '1' })).status,
      404,
    );

    const path = `/api/applications/PLEIADE-GI/versions/${version.id}`;
    const renamed = await valideur.patch(path, { versionLabel: '4.0.1' });
    assert.deepEqual(
      [
        (renamed.body as ApplicationVersion).versionLabel,
        (renamed.body as ApplicationVersion).releasedAt,
      ],
      ['4.0.1', null],
    );
    // A version of another application is not reachable through this one.
    assert.equal(
      (
        await valideur.patch(`/api/applications/PLEIADE-GD/versions/${version.id}`, {
          versionLabel: 'x',
        })
      ).status,
      404,
    );
    const deprecated = await valideur.post(`${path}/deprecate`);
    assert.equal((deprecated.body as ApplicationVersion).isDeprecated, true);
    assert.equal(catalogMails().length, 3, 'add, edit, deprecate');
  });
});
