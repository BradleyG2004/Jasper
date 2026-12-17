import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type {
  ApplicationVersion,
  CreateReservationResponse,
  EnvSuggestion,
  Occupation,
  ReservationConflictDetails,
  ReservationRequest,
} from '@eenv/shared';
import type { CreateReservationInput } from '@eenv/shared/reservations';
import { openTestDb, seedTestDb, skipWithoutDb, wipeAuthTables } from '../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../testing/http.js';

const ALICE = 'alice.martin@malakoffhumanis.com';
const BOB = 'bob.durand@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';
const REASON = 'Recette MIG3 prioritaire sur cette période.';

// Far from the seed occupations, which sit around "now".
const REQUEST: CreateReservationInput = {
  projectName: 'Refonte espace client',
  teamName: 'Intégration',
  testType: 'Recette fonctionnelle',
  envCode: 'FORM',
  startDate: '2030-12-15',
  endDate: '2030-12-18',
};

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('reservation request workflow', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;
  let alice: TestClient;
  let bob: TestClient;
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
    alice = await signedInClient(app, pool, ALICE);
    bob = await signedInClient(app, pool, BOB);
    valideur = await signedInClient(app, pool, VALIDEUR, 'valideur');
    app.mails.sent.length = 0;
  });

  async function create(
    client: TestClient,
    input: CreateReservationInput = REQUEST,
  ): Promise<ReservationRequest> {
    const res = await client.post('/api/reservation-requests', input);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return (res.body as CreateReservationResponse).reservation;
  }

  async function versionsOf(code: string): Promise<ApplicationVersion[]> {
    return (await alice.get(`/api/applications/${code}/versions`)).body as ApplicationVersion[];
  }

  void it('creates a pending request with its applications and signals the valideurs', async () => {
    const [gd9] = await versionsOf('PLEIADE-GD');
    const res = await alice.post('/api/reservation-requests', {
      ...REQUEST,
      mepDate: '2031-01-05',
      appsVersionsFreeText: 'GI à confirmer',
      apps: [{ appCode: 'pleiade-gd', versionId: gd9?.id }, { appCode: 'PLEIADE-GI' }],
      note: '  ',
    });
    assert.equal(res.status, 201);
    const { reservation, envSuggestion } = res.body as CreateReservationResponse;
    assert.equal(envSuggestion.free, true);
    assert.deepEqual(
      {
        status: reservation.status,
        env: reservation.environment.code,
        startAt: reservation.startAt,
        endAt: reservation.endAt,
        mepDate: reservation.mepDate,
        note: reservation.note,
        demandeur: reservation.demandeur.email,
        apps: reservation.apps.map((a) => [a.application.code, a.version?.versionLabel ?? null]),
      },
      {
        status: 'pending',
        env: 'FORM',
        startAt: '2030-12-15T00:00:00.000Z',
        endAt: '2030-12-19T00:00:00.000Z',
        mepDate: '2031-01-05',
        note: null,
        demandeur: ALICE,
        apps: [
          ['PLEIADE-GD', '9.0'],
          ['PLEIADE-GI', null],
        ],
      },
    );
    assert.ok(Math.abs(Date.parse(reservation.createdAt) - Date.now()) < 60_000);
    assert.deepEqual(
      app.mails.sent.map((m) => [m.to, m.subject]),
      [[VALIDEUR, 'Nouvelle demande de réservation : FORM']],
    );
    assert.match(app.mails.sent[0]?.text ?? '', /\/reservations\/[0-9a-f-]{36}/);
  });

  void it('leaves requests to demandeurs: a valideur creates the occupation directly', async () => {
    const res = await valideur.post('/api/reservation-requests', REQUEST);
    assert.equal(res.status, 403);
  });

  void it('refuses invalid environments, applications and versions', async () => {
    const [deprecated] = (await versionsOf('PLEIADE-ESRC')).filter((v) => v.isDeprecated);
    const [gd] = await versionsOf('PLEIADE-GD');
    const cases: [Partial<CreateReservationInput>, string][] = [
      [{ endDate: '2030-12-01' }, 'VALIDATION_ERROR'],
      [{ projectName: 'ab' }, 'VALIDATION_ERROR'],
      [{ envCode: 'NOPE' }, 'UNKNOWN_ENVIRONMENT'],
      [{ apps: [{ appCode: 'NOPE' }] }, 'UNKNOWN_APPLICATION'],
      [{ apps: [{ appCode: 'PLEIADE-ESRC', versionId: deprecated?.id }] }, 'UNKNOWN_VERSION'],
      [{ apps: [{ appCode: 'PLEIADE-GI', versionId: gd?.id }] }, 'UNKNOWN_VERSION'],
    ];
    for (const [patch, code] of cases) {
      const res = await alice.post('/api/reservation-requests', { ...REQUEST, ...patch });
      assert.equal(res.status, 400, code);
      assert.equal(errorCode(res.body), code);
    }
    const [count] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS n FROM eenv_reservation_requests',
    );
    assert.equal(count[0]?.n, 0, 'a failed request leaves nothing behind');
  });

  void it('takes the suggested environment when none is chosen', async () => {
    const suggest = async () =>
      (await alice.get('/api/reservation-requests/suggest-env?start=2030-12-15&end=2030-12-18'))
        .body as EnvSuggestion;
    assert.deepEqual(await suggest(), {
      suggested: 'FTPM',
      alternatives: ['CTPM', 'PERF', 'FORM'],
      free: true,
    });
    const { envCode: _omitted, ...withoutEnv } = REQUEST;
    const reservation = await create(alice, withoutEnv);
    assert.equal(reservation.environment.code, 'FTPM');
    await valideur.post(`/api/reservation-requests/${reservation.id}/approve`);
    assert.equal((await suggest()).suggested, 'CTPM', 'FTPM is now busy');
    assert.equal(
      (await alice.get('/api/reservation-requests/suggest-env?start=2030-12-15')).status,
      400,
    );
  });

  void it('keeps demandeurs to their own requests', async () => {
    const mine = await create(alice);
    const bobs = await create(bob);
    const listed = async (client: TestClient, query: string) =>
      ((await client.get(`/api/reservation-requests${query}`)).body as ReservationRequest[]).map(
        (r) => r.id,
      );
    assert.deepEqual(await listed(alice, '?status=pending'), [mine.id], 'no mine=true needed');
    assert.deepEqual(await listed(valideur, '?status=pending'), [bobs.id, mine.id]);
    assert.deepEqual(await listed(valideur, '?mine=true'), []);
    assert.equal((await alice.get(`/api/reservation-requests/${bobs.id}`)).status, 404);
    assert.equal((await alice.get(`/api/reservation-requests/${mine.id}`)).status, 200);
    assert.equal((await alice.post(`/api/reservation-requests/${mine.id}/approve`)).status, 403);
    assert.equal(
      (await alice.post(`/api/reservation-requests/${mine.id}/reject`, { reason: REASON })).status,
      403,
    );
  });

  void it('approval creates the occupation, audited and signalled', async () => {
    const reservation = await create(alice, { ...REQUEST, note: 'Jeu de données client' });
    const res = await valideur.post(`/api/reservation-requests/${reservation.id}/approve`, {
      reason: 'OK pour nous',
    });
    assert.equal(res.status, 200);
    const approved = res.body as ReservationRequest;
    assert.equal(approved.status, 'approved');
    assert.equal(approved.decidedBy?.email, VALIDEUR);
    assert.equal(approved.decisionReason, 'OK pour nous');
    assert.ok(approved.occupationId);

    const occupations = (
      await alice.get('/api/occupations?from=2030-12-01T00:00:00Z&to=2031-01-01T00:00:00Z')
    ).body as Occupation[];
    assert.deepEqual(
      occupations.map((o) => ({
        id: o.id,
        env: o.environment.code,
        type: o.type.code,
        title: o.title,
        description: o.description,
        author: o.authorUpn,
        requester: o.requesterUpn,
        requesterLabel: o.requesterLabel,
        allDay: o.allDay,
        reservationRequestId: o.reservationRequestId,
      })),
      [
        {
          id: approved.occupationId,
          env: 'FORM',
          type: 'utilisation',
          title: 'Refonte espace client — Intégration',
          description: 'Jeu de données client',
          author: VALIDEUR,
          requester: ALICE,
          requesterLabel: 'alice.martin',
          allDay: true,
          reservationRequestId: reservation.id,
        },
      ],
    );
    const [audit] = await pool.query<RowDataPacket[]>(
      "SELECT entity_type, action FROM eenv_audit_log WHERE actor_upn = ? AND entity_type <> 'user' ORDER BY created_at",
      [VALIDEUR],
    );
    assert.deepEqual(
      audit.map((row) => `${String(row.entity_type)}:${String(row.action)}`),
      ['reservation_request:reservation_approved', 'occupation:create'],
    );
    const mail = app.mails.sent.at(-1);
    assert.equal(mail?.to, ALICE);
    assert.equal(mail.subject, 'Ta demande de réservation est acceptée');
    assert.match(mail.text, /Motif : OK pour nous/);

    const again = await valideur.post(`/api/reservation-requests/${reservation.id}/approve`);
    assert.equal(errorCode(again.body), 'RESERVATION_DECIDED');
  });

  void it('lists the conflicts and needs force to approve over them', async () => {
    const first = await create(alice);
    await valideur.post(`/api/reservation-requests/${first.id}/approve`);
    const overlapping = await create(bob, {
      ...REQUEST,
      startDate: '2030-12-18',
      endDate: '2030-12-20',
    });

    const refused = await valideur.post(`/api/reservation-requests/${overlapping.id}/approve`);
    assert.equal(refused.status, 409);
    assert.equal(errorCode(refused.body), 'RESERVATION_CONFLICTS');
    const { conflicts } = (refused.body as { error: { details: ReservationConflictDetails } }).error
      .details;
    assert.deepEqual(
      conflicts.map((c) => c.title),
      ['Refonte espace client — Intégration'],
    );
    const [still] = await pool.query<RowDataPacket[]>(
      'SELECT status FROM eenv_reservation_requests WHERE id = ?',
      [overlapping.id],
    );
    assert.equal(still[0]?.status, 'pending', 'nothing changed');

    const forced = await valideur.post(`/api/reservation-requests/${overlapping.id}/approve`, {
      force: true,
    });
    assert.equal((forced.body as ReservationRequest).status, 'approved');
  });

  void it('takes team and test type from the lists, and lets the valideur move the request', async () => {
    // The seed keeps added options: drop the one a previous run created.
    await pool.query("DELETE FROM eenv_request_options WHERE kind = 'team' AND label = 'Nouvelle'");
    const offList = await alice.post('/api/reservation-requests', {
      ...REQUEST,
      testType: 'Tests au hasard',
    });
    assert.equal(errorCode(offList.body), 'UNKNOWN_OPTION');
    assert.equal(
      (await alice.post('/api/request-options', { kind: 'team', label: 'Nouvelle' })).status,
      403,
    );
    const added = await valideur.post('/api/request-options', { kind: 'team', label: 'Nouvelle' });
    assert.equal(added.status, 201);

    const { projectName: _omitted, ...withoutProject } = REQUEST;
    const reservation = await create(alice, {
      ...withoutProject,
      teamName: 'Nouvelle',
      needsPerformance: true,
    });
    assert.equal(reservation.projectName, 'Recette fonctionnelle', 'the test type names it');
    assert.equal(reservation.needsPerformance, true);
    const moved = await valideur.post(`/api/reservation-requests/${reservation.id}/approve`, {
      envCode: 'PERF',
    });
    assert.equal(moved.status, 200);
    assert.equal((moved.body as ReservationRequest).environment.code, 'PERF');
  });

  void it('rejects with a mandatory reason', async () => {
    const reservation = await create(alice);
    const path = `/api/reservation-requests/${reservation.id}`;
    assert.equal((await valideur.post(`${path}/reject`, {})).status, 400);
    const rejected = await valideur.post(`${path}/reject`, { reason: REASON });
    assert.equal((rejected.body as ReservationRequest).status, 'rejected');
    assert.equal((rejected.body as ReservationRequest).occupationId, null);
    assert.equal(app.mails.sent.at(-1)?.subject, 'Ta demande de réservation est refusée');
    assert.match(app.mails.sent.at(-1)?.text ?? '', new RegExp(`Motif : ${REASON}`));
    assert.equal(errorCode((await alice.post(`${path}/cancel`)).body), 'RESERVATION_DECIDED');
  });

  void it('lets only the demandeur cancel, while pending', async () => {
    const reservation = await create(alice);
    const path = `/api/reservation-requests/${reservation.id}`;
    assert.equal((await bob.post(`${path}/cancel`)).status, 404);
    assert.equal((await valideur.post(`${path}/cancel`)).status, 404);
    const cancelled = await alice.post(`${path}/cancel`);
    assert.equal((cancelled.body as ReservationRequest).status, 'cancelled');
    assert.equal(errorCode((await valideur.post(`${path}/approve`)).body), 'RESERVATION_DECIDED');
  });
});
