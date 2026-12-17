import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { ImportAnalysis } from '@eenv/shared';
import { openTestDb, seedTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../testing/http.js';

const DEMANDEUR = 'alice.martin@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';

const OCCUPATIONS = [
  'environment_code;type_code;start_at;end_at;title;author_email;requester_email',
  'PERF;refresh;2027-03-01;2027-03-01;Refresh import;ops@example.com;',
  'NOPE;refresh;2027-03-02;2027-03-02;Env inconnu;ops@example.com;',
  'PERF;utilisation;2027-03-03;2027-03-04;Sans demandeur;ops@example.com;',
  'PERF;utilisation;2027-03-05T08:00:00Z;2027-03-05T12:00:00Z;Matin;ops@example.com;dev@example.com',
  'PROD;utilisation;2027-03-06;2027-03-06;Recette en prod;ops@example.com;dev@example.com',
].join('\r\n');

/** Step 2 with no choice to make. */
const NONE = `decisions=${encodeURIComponent('{}')}`;

async function count(pool: Pool, sql: string): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>(sql);
  return Number(rows[0]?.n);
}

void describe('csv import', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;
  let demandeur: TestClient;
  let valideur: TestClient;
  const csvOccupations = () =>
    count(pool, "SELECT COUNT(*) AS n FROM eenv_occupations WHERE source = 'csv'");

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
  });

  void it('is for valideurs only and wants text/csv', async () => {
    assert.equal((await demandeur.upload('/api/csv/import/occupations', OCCUPATIONS)).status, 403);
    const json = await valideur.post('/api/csv/import/occupations', { rows: [] });
    assert.equal(json.status, 415);
  });

  void it('analyses first: lists unreadable lines and what would change, writes nothing', async () => {
    const res = await valideur.upload('/api/csv/import/occupations', `\uFEFF${OCCUPATIONS}`);
    assert.equal(res.status, 200);
    const analysis = res.body as ImportAnalysis;
    assert.deepEqual(analysis.failedRows, [
      { rowNumber: 3, errors: ['environment_code : NOPE inconnu ou inactif'] },
      { rowNumber: 4, errors: ['requester_email : obligatoire pour le type utilisation'] },
      { rowNumber: 6, errors: ['environment_code : la production n’est pas réservable'] },
    ]);
    assert.deepEqual(
      analysis.items.map((i) => [i.key, i.status]),
      [
        ['2', 'new'],
        ['5', 'new'],
      ],
    );
    assert.equal(await csvOccupations(), 0);
  });

  void it('applies the decisions: new lines, all-day when bounds are midnights', async () => {
    const res = await valideur.upload(`/api/csv/import/occupations?${NONE}`, OCCUPATIONS);
    assert.deepEqual(res.body, { added: 2, updated: 0, skipped: 0 });
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT title, all_day, end_at FROM eenv_occupations WHERE source = 'csv' ORDER BY start_at",
    );
    assert.deepEqual(
      rows.map((r) => [String(r.title), Number(r.all_day), (r.end_at as Date).toISOString()]),
      [
        ['Refresh import', 1, '2027-03-02T00:00:00.000Z'],
        ['Matin', 0, '2027-03-05T12:00:00.000Z'],
      ],
    );
    assert.equal(
      await count(pool, "SELECT COUNT(*) AS n FROM eenv_audit_log WHERE action = 'create'"),
      2,
    );
    // The same file again: everything is already there.
    const again = (await valideur.upload('/api/csv/import/occupations', OCCUPATIONS))
      .body as ImportAnalysis;
    assert.deepEqual(
      again.items.map((i) => i.status),
      ['same', 'same'],
    );
  });

  void it('makes the user settle a campaign found at other dates', async () => {
    await valideur.upload(`/api/csv/import/occupations?${NONE}`, OCCUPATIONS);
    const moved = OCCUPATIONS.replace(
      '2027-03-01;2027-03-01;Refresh',
      '2027-03-08;2027-03-09;Refresh',
    );
    const analysis = (await valideur.upload('/api/csv/import/occupations', moved))
      .body as ImportAnalysis;
    const [conflict] = analysis.items.filter((i) => i.status === 'conflict');
    assert.equal(conflict?.key, '2');
    const replace = conflict.choices.find((c) => c.value.startsWith('replace:'));
    assert.ok(replace, JSON.stringify(conflict.choices));

    const blind = await valideur.upload(`/api/csv/import/occupations?${NONE}`, moved);
    assert.equal(blind.status, 409);
    const decided = await valideur.upload(
      `/api/csv/import/occupations?decisions=${encodeURIComponent(JSON.stringify({ 2: replace.value }))}`,
      moved,
    );
    assert.deepEqual(decided.body, { added: 0, updated: 1, skipped: 1 });
    assert.equal(
      await count(
        pool,
        "SELECT COUNT(*) AS n FROM eenv_occupations WHERE title = 'Refresh import' AND start_at = '2027-03-08'",
      ),
      1,
    );
    assert.equal(await csvOccupations(), 2);
  });

  void it('moves the approved request along when « Remplacer » moves its campaign', async () => {
    const request = [
      'demandeur_email;project_name;team_name;test_type;environment_code;start_at;end_at',
      `${DEMANDEUR};Projet R;Intégration;Recette fonctionnelle;PERF;2027-06-01;2027-06-04`,
    ].join('\n');
    await valideur.upload(`/api/csv/import/reservation-requests?${NONE}`, request);
    const [[row]] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM eenv_reservation_requests WHERE project_name = 'Projet R'",
    );
    const id = String(row?.id);
    const approved = await valideur.post(`/api/reservation-requests/${id}/approve`, {
      force: true,
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));

    const moved = [
      'environment_code;type_code;start_at;end_at;title;author_email;requester_email',
      `PERF;utilisation;2027-06-08;2027-06-10;Projet R — Intégration;ops@example.com;${DEMANDEUR}`,
    ].join('\n');
    const analysis = (await valideur.upload('/api/csv/import/occupations', moved))
      .body as ImportAnalysis;
    const replace = analysis.items[0]?.choices.find((c) => c.value.startsWith('replace:'));
    assert.ok(replace, JSON.stringify(analysis));
    const decided = await valideur.upload(
      `/api/csv/import/occupations?decisions=${encodeURIComponent(JSON.stringify({ 2: replace.value }))}`,
      moved,
    );
    assert.deepEqual(decided.body, { added: 0, updated: 1, skipped: 0 });
    const mine = (await demandeur.get(`/api/reservation-requests/${id}`)).body as {
      startAt: string;
      endAt: string;
    };
    assert.equal(mine.startAt, '2027-06-08T00:00:00.000Z');
    assert.equal(mine.endAt, '2027-06-11T00:00:00.000Z');
  });

  void it('imports pending requests for existing accounts, without mails', async () => {
    app.mails.sent.length = 0;
    const csv = [
      'demandeur_email;project_name;team_name;test_type;environment_code;start_at;end_at;mep_date;status',
      `${DEMANDEUR.toUpperCase()};Projet CSV;Intégration;Recette fonctionnelle;perf;2027-04-01;2027-04-03;;`,
      'inconnu@example.com;Projet X;Intégration;Recette fonctionnelle;PERF;2027-04-01;2027-04-03;;pending',
      `${DEMANDEUR};Projet Y;Intégration;Recette fonctionnelle;PERF;2027-04-05;2027-04-04;;approved`,
      `${DEMANDEUR};Projet Z;Intégration;Recette fonctionnelle;PERF;2027-05-03;2027-05-07;2027-04-30;`,
    ].join('\n');
    const analysis = (await valideur.upload('/api/csv/import/reservation-requests', csv))
      .body as ImportAnalysis;
    assert.deepEqual(analysis.failedRows, [
      { rowNumber: 3, errors: ['demandeur_email : aucun compte inconnu@example.com'] },
      { rowNumber: 4, errors: ['status : seul pending est importable'] },
    ]);
    assert.deepEqual(
      analysis.items.map((i) => [i.key, i.status, i.issues]),
      [
        ['2', 'new', []],
        [
          '5',
          'conflict',
          [
            'La date de MEP est antérieure au début de l’utilisation : vérifie les dates (la demande reste possible).',
          ],
        ],
      ],
    );
    const res = await valideur.upload(
      `/api/csv/import/reservation-requests?decisions=${encodeURIComponent(JSON.stringify({ 5: 'skip' }))}`,
      csv,
    );
    assert.deepEqual(res.body, { added: 1, updated: 0, skipped: 1 });
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT r.status, u.email FROM eenv_reservation_requests r
         JOIN eenv_users u ON u.id = r.demandeur_id WHERE r.project_name = 'Projet CSV'`,
    );
    assert.deepEqual(
      rows.map((r) => [String(r.status), String(r.email)]),
      [['pending', DEMANDEUR]],
    );
    assert.equal(app.mails.sent.length, 0);
    // Imported again: the open request is flagged, not silently doubled.
    const again = (await valideur.upload('/api/csv/import/reservation-requests', csv))
      .body as ImportAnalysis;
    assert.deepEqual(again.items[0]?.issues, [
      'Déjà demandée : même demandeur, environnement et dates (en attente ou approuvée)',
    ]);
  });

  void it('exports occupations to valideurs, in a file the import reads back', async () => {
    assert.equal((await demandeur.get('/api/csv/export/occupations')).status, 403);
    await valideur.upload(`/api/csv/import/occupations?${NONE}`, OCCUPATIONS);
    const res = await valideur.get(
      '/api/csv/export/occupations?from=2027-03-01&to=2027-03-31&env=PERF',
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/csv; charset=utf-8/);
    assert.match(
      res.headers.get('content-disposition') ?? '',
      /occupations-\d{4}-\d{2}-\d{2}\.csv/,
    );
    const text = res.body as string;
    assert.ok(text.startsWith('\uFEFFenvironment_code;type_code;start_at;end_at;'), text);
    assert.ok(text.includes('PERF;refresh;2027-03-01;2027-03-01;Refresh import;'), text);
    assert.ok(text.includes('2027-03-05T08:00:00.000Z;2027-03-05T12:00:00.000Z;Matin'), text);

    await pool.query("DELETE FROM eenv_occupations WHERE source = 'csv'");
    const back = await valideur.upload(`/api/csv/import/occupations?${NONE}`, text);
    assert.deepEqual(back.body, { added: 2, updated: 0, skipped: 0 });
  });

  void it('exports the calendar to Excel, in a file the campaigns import reads back', async () => {
    const res = await demandeur.get('/api/csv/export/calendar?from=2026-01-01&to=2027-12-31');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /spreadsheetml\.sheet/);
    assert.match(
      res.headers.get('content-disposition') ?? '',
      /calendrier-\d{4}-\d{2}-\d{2}\.xlsx/,
    );

    const back = await valideur.upload(
      '/api/csv/import/campaigns',
      res.bytes,
      'application/octet-stream',
    );
    const analysis = back.body as ImportAnalysis;
    assert.deepEqual(analysis.failedRows, []);
    assert.ok(analysis.items.length > 0);
    assert.deepEqual(
      analysis.items.filter((item) => item.status !== 'same'),
      [],
    );
  });

  void it('limits a demandeur to their own requests, and recaps their period', async () => {
    const csv = [
      'demandeur_email;project_name;team_name;test_type;environment_code;start_at;end_at',
      `${DEMANDEUR};Projet A;Intégration;Recette fonctionnelle;PERF;2027-04-01;2027-04-03`,
      `${VALIDEUR};Projet V;Intégration;Recette fonctionnelle;PERF;2027-04-01;2027-04-03`,
    ].join('\n');
    await valideur.upload(`/api/csv/import/reservation-requests?${NONE}`, csv);

    const mine = await demandeur.get('/api/csv/export/reservations?demandeur=' + VALIDEUR);
    assert.match(mine.headers.get('content-disposition') ?? '', /reservations-mine-/);
    const lines = (mine.body as string).trim().split('\r\n');
    assert.ok(
      lines.slice(1).every((line) => line.startsWith(DEMANDEUR)),
      mine.body as string,
    );
    assert.ok(
      lines.some((line) =>
        line.includes('Projet A;Intégration;Recette fonctionnelle;non;PERF;2027-04-01;2027-04-03'),
      ),
      lines.join('|'),
    );

    const all = await valideur.get('/api/csv/export/reservations?from=2027-04-01&to=2027-04-30');
    assert.ok((all.body as string).includes('Projet V'));

    const recap = await demandeur.get(
      '/api/me/recap?format=csv&period_start=2027-04-01&period_end=2027-04-30',
    );
    assert.equal(recap.status, 200);
    assert.match(
      recap.headers.get('content-disposition') ?? '',
      /recap-moi-2027-04-01-au-2027-04-30\.csv/,
    );
    assert.deepEqual((recap.body as string).trim().split('\r\n').slice(1), [
      'demande;PERF;2027-04-01;2027-04-03;Projet A — Intégration;;pending',
    ]);
    assert.equal((await demandeur.get('/api/me/recap?period_start=2027-04-01')).status, 400);
  });

  void it('rejects a file that is not UTF-8', async () => {
    const latin1 = new Uint8Array([...new TextEncoder().encode('title\n'), 0x52, 0xe9]);
    const res = await valideur.upload('/api/csv/import/occupations', latin1);
    assert.equal(res.status, 400);
    assert.equal((res.body as { error: { code: string } }).error.code, 'CSV_ENCODING');
  });
});
