import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Occupation } from '@eenv/shared';
import { openTestDb, seedTestDb, skipWithoutDb, wipeAuthTables } from '../../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../../testing/http.js';

const DEMANDEUR = 'alice.martin@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';

// Two utilisations (overlaps refused), a refresh (overlaps allowed) and a dérogation (never
// blocks) on PROJ2, March 2027.
const FIXTURES = [
  'environment_code;type_code;start_at;end_at;title;author_email;requester_email',
  'PROJ2;utilisation;2027-03-01;2027-03-05;Recette A;ops@example.com;dev@example.com',
  'PROJ2;utilisation;2027-03-10;2027-03-12;Recette B;ops@example.com;dev@example.com',
  'PROJ2;refresh;2027-03-20;2027-03-20;Refresh;ops@example.com;',
  'PROJ2;derogation;2027-03-25;2027-03-27;Dérogation;ops@example.com;',
].join('\n');

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('occupation editing', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;
  let demandeur: TestClient;
  let valideur: TestClient;
  const ids = new Map<string, string>();

  before(async () => {
    pool = await openTestDb();
    app = await startTestApp(pool);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM eenv_occupations WHERE source = 'csv'");
    await wipeAuthTables(pool);
    await seedTestDb();
    demandeur = await signedInClient(app, pool, DEMANDEUR);
    valideur = await signedInClient(app, pool, VALIDEUR, 'valideur');
    const imported = await valideur.upload(
      '/api/csv/import/occupations?decisions=%7B%7D',
      FIXTURES,
    );
    assert.equal(imported.status, 200, JSON.stringify(imported.body));
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT id, title FROM eenv_occupations WHERE source = 'csv'",
    );
    for (const row of rows) ids.set(String(row.title), String(row.id));
  });

  const patch = (title: string, body: unknown, client = valideur) =>
    client.patch(`/api/occupations/${ids.get(title) ?? ''}`, body);

  void it('does not count dérogations as making the environment unavailable', async () => {
    const created = await valideur.post('/api/occupations', {
      envCode: 'PROJ2',
      typeCode: 'utilisation',
      startDate: '2027-03-26',
      endDate: '2027-03-26',
      title: 'Recette pendant dérogation',
      requesterUpn: 'dev@example.com',
    });
    assert.equal(created.status, 201);
  });

  void it('lets valideurs create whole-day occupations, checking overlaps and the requester', async () => {
    const body = {
      envCode: 'proj2',
      typeCode: 'utilisation',
      startDate: '2027-03-04',
      endDate: '2027-03-06',
      title: 'Recette C',
      requesterUpn: 'dev@example.com',
    };
    assert.equal((await demandeur.post('/api/occupations', body)).status, 403);
    const refused = await valideur.post('/api/occupations', body);
    assert.equal(errorCode(refused.body), 'OCCUPATION_CONFLICTS');
    const noRequester = await valideur.post('/api/occupations', { ...body, requesterUpn: '' });
    assert.equal(errorCode(noRequester.body), 'REQUESTER_REQUIRED');

    const created = await valideur.post('/api/occupations', {
      ...body,
      force: true,
      source: 'jasper',
    });
    assert.equal(created.status, 201);
    const occupation = created.body as Occupation;
    assert.deepEqual(
      [occupation.environment.code, occupation.allDay, occupation.startAt, occupation.endAt],
      ['PROJ2', true, '2027-03-04T00:00:00.000Z', '2027-03-07T00:00:00.000Z'],
    );
    assert.equal(occupation.authorUpn, VALIDEUR);
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT source FROM eenv_occupations WHERE id = ?',
      [occupation.id],
    );
    assert.equal(rows[0]?.source, 'jasper');
    // A refresh may overlap: no conflict check, no requester needed.
    const refresh = await valideur.post('/api/occupations', {
      ...body,
      typeCode: 'refresh',
      requesterUpn: undefined,
      title: 'Refresh bis',
    });
    assert.equal(refresh.status, 201);
    await pool.query('DELETE FROM eenv_occupations WHERE id IN (?)', [
      [occupation.id, (refresh.body as Occupation).id],
    ]);
  });

  void it('lets valideurs edit and audits the change', async () => {
    assert.equal((await patch('Recette A', { title: 'X' }, demandeur)).status, 403);
    const res = await patch('Recette A', { title: 'Recette A bis', description: 'note' });
    assert.equal(res.status, 200);
    const occupation = res.body as Occupation;
    assert.equal(occupation.title, 'Recette A bis');
    assert.equal(occupation.description, 'note');
    const [audit] = await pool.query<RowDataPacket[]>(
      "SELECT actor_upn FROM eenv_audit_log WHERE action = 'update' AND entity_id = ?",
      [occupation.id],
    );
    assert.deepEqual(
      audit.map((row) => String(row.actor_upn)),
      [VALIDEUR],
    );
  });

  void it('refuses an overlap unless forced, or unless the type allows it', async () => {
    const move = { startDate: '2027-03-04', endDate: '2027-03-06' };
    const refused = await patch('Recette B', move);
    assert.equal(refused.status, 409);
    assert.equal(errorCode(refused.body), 'OCCUPATION_CONFLICTS');
    const forced = await patch('Recette B', { ...move, force: true });
    assert.equal(forced.status, 200);
    assert.equal((forced.body as Occupation).endAt, '2027-03-07T00:00:00.000Z');

    assert.equal(
      (await patch('Refresh', { startDate: '2027-03-02', endDate: '2027-03-02' })).status,
      200,
    );
    // A title change alone is not re-checked, even on an occupation that overlaps.
    assert.equal((await patch('Recette B', { title: 'Renamed' })).status, 200);
  });

  void it('keeps legacy free-text requesters editable, and re-checks a type change', async () => {
    await pool.execute(
      "UPDATE eenv_occupations SET requester_upn = NULL, requester_label = 'Équipe TPM' WHERE id = ?",
      [ids.get('Recette A') ?? ''],
    );
    assert.equal((await patch('Recette A', { title: 'Recette A2' })).status, 200);
    const replaced = await patch('Recette A', { requesterUpn: 'dev@example.com' });
    assert.equal((replaced.body as Occupation).requesterLabel, null);

    await patch('Refresh', { startDate: '2027-03-02', endDate: '2027-03-02' });
    const retyped = await patch('Refresh', {
      typeCode: 'utilisation',
      requesterUpn: 'dev@example.com',
    });
    assert.equal(errorCode(retyped.body), 'OCCUPATION_CONFLICTS');
  });

  void it('moves the approved request along with its occupation', async () => {
    const created = await demandeur.post('/api/reservation-requests', {
      projectName: 'Projet suivi',
      teamName: 'Équipe suivi',
      testType: 'Recette fonctionnelle',
      envCode: 'PROJ3',
      startDate: '2027-05-03',
      endDate: '2027-05-04',
    });
    const requestId = (created.body as { reservation: { id: string } }).reservation.id;
    const approved = await valideur.post(`/api/reservation-requests/${requestId}/approve`, {});
    const occupationId = (approved.body as { occupationId: string }).occupationId;
    await valideur.patch(`/api/occupations/${occupationId}`, {
      envCode: 'PROJ4',
      startDate: '2027-05-10',
      endDate: '2027-05-12',
    });
    const after = (await demandeur.get(`/api/reservation-requests/${requestId}`)).body as {
      environment: { code: string };
      startAt: string;
      endAt: string;
    };
    assert.deepEqual(
      [after.environment.code, after.startAt, after.endAt],
      ['PROJ4', '2027-05-10T00:00:00.000Z', '2027-05-13T00:00:00.000Z'],
    );

    await valideur.patch(`/api/occupations/${occupationId}`, {
      status: 'cancelled',
      reason: 'Projet arrêté',
    });
    const cancelled = (await demandeur.get(`/api/reservation-requests/${requestId}`)).body as {
      status: string;
      decisionReason: string | null;
    };
    assert.deepEqual([cancelled.status, cancelled.decisionReason], ['cancelled', 'Projet arrêté']);
  });

  void it('cancels, and checks the requester rule and the input', async () => {
    const cancelled = await patch('Recette A', { status: 'cancelled', reason: 'Projet arrêté' });
    assert.equal((cancelled.body as Occupation).status, 'cancelled');
    const noRequester = await patch('Recette B', { requesterUpn: null });
    assert.equal(errorCode(noRequester.body), 'REQUESTER_REQUIRED');
    assert.equal((await patch('Recette B', { startDate: '2027-03-11' })).status, 400);
    assert.equal((await patch('Recette B', { envCode: 'NOPE' })).status, 400);
    const missing = await valideur.patch('/api/occupations/00000000-0000-4000-8000-000000000000', {
      title: 'x',
    });
    assert.equal(missing.status, 404);
  });
});
