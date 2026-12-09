import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { RolePromotionRequest, User } from '@eenv/shared';
import { openTestDb, skipWithoutDb, wipeAuthTables } from '../../testing/db.js';
import { signedInClient, startTestApp, type TestApp, type TestClient } from '../../testing/http.js';

const DEMANDEUR = 'alice.martin@malakoffhumanis.com';
const VALIDEUR = 'bradley.k@malakoffhumanis.com';
const REASON = 'Je pilote les recettes de la MIG3 ce trimestre.';

function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | undefined)?.error?.code;
}

void describe('role promotion workflow', { skip: skipWithoutDb }, () => {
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
    demandeur = await signedInClient(app, pool, DEMANDEUR);
    valideur = await signedInClient(app, pool, VALIDEUR, 'valideur');
  });

  async function requestPromotion(): Promise<RolePromotionRequest> {
    const res = await demandeur.post('/api/role-promotions', { reason: REASON });
    assert.equal(res.status, 201);
    return res.body as RolePromotionRequest;
  }

  void it('creates one pending request per demandeur', async () => {
    const short = await demandeur.post('/api/role-promotions', { reason: 'court' });
    assert.equal(short.status, 400);
    const request = await requestPromotion();
    assert.equal(request.status, 'pending');
    assert.equal(request.user.email, DEMANDEUR);
    // created_at comes from a MySQL default: the UTC session keeps it in step with the API.
    assert.ok(Math.abs(Date.parse(request.createdAt) - Date.now()) < 60_000, request.createdAt);
    const again = await demandeur.post('/api/role-promotions', { reason: REASON });
    assert.equal(errorCode(again.body), 'PROMOTION_PENDING');
    const mine = await demandeur.get('/api/role-promotions/mine');
    assert.equal((mine.body as RolePromotionRequest).id, request.id);
  });

  void it('keeps the inbox and decisions to valideurs', async () => {
    const request = await requestPromotion();
    assert.equal((await demandeur.get('/api/role-promotions?status=pending')).status, 403);
    assert.equal((await demandeur.post(`/api/role-promotions/${request.id}/approve`)).status, 403);
    const valideurAsks = await valideur.post('/api/role-promotions', { reason: REASON });
    assert.equal(errorCode(valideurAsks.body), 'ALREADY_VALIDEUR');
  });

  void it('approval makes the demandeur a valideur at once, audited and notified', async () => {
    const request = await requestPromotion();
    const inbox = await valideur.get('/api/role-promotions?status=pending');
    assert.deepEqual(
      (inbox.body as RolePromotionRequest[]).map((r) => [r.id, r.user.email, r.reason]),
      [[request.id, DEMANDEUR, REASON]],
    );

    const approved = await valideur.post(`/api/role-promotions/${request.id}/approve`);
    assert.equal((approved.body as RolePromotionRequest).status, 'approved');
    const me = await demandeur.get('/api/auth/me');
    assert.equal((me.body as User).role, 'valideur', 'same session, new role');
    assert.equal((await demandeur.get('/api/role-promotions?status=pending')).status, 200);

    assert.match(app.mails.sent.at(-1)?.subject ?? '', /acceptée/);
    assert.equal(app.mails.sent.at(-1)?.to, DEMANDEUR);
    const [audit] = await pool.query<RowDataPacket[]>(
      "SELECT actor_upn FROM eenv_audit_log WHERE action = 'role_promoted'",
    );
    assert.deepEqual(audit, [{ actor_upn: VALIDEUR }]);

    const twice = await valideur.post(`/api/role-promotions/${request.id}/approve`);
    assert.equal(errorCode(twice.body), 'PROMOTION_DECIDED');
  });

  void it('rejection needs a reason, keeps the role and mails the reason', async () => {
    const request = await requestPromotion();
    const noReason = await valideur.post(`/api/role-promotions/${request.id}/reject`, {});
    assert.equal(noReason.status, 400);
    const rejected = await valideur.post(`/api/role-promotions/${request.id}/reject`, {
      reason: 'Pas de besoin identifié pour le moment.',
    });
    const body = rejected.body as RolePromotionRequest;
    assert.deepEqual(
      [body.status, body.decisionReason],
      ['rejected', 'Pas de besoin identifié pour le moment.'],
    );
    assert.equal(((await demandeur.get('/api/auth/me')).body as User).role, 'demandeur');
    assert.match(app.mails.sent.at(-1)?.text ?? '', /Pas de besoin identifié/);
    const [audit] = await pool.query<RowDataPacket[]>(
      "SELECT entity_id FROM eenv_audit_log WHERE action = 'role_promotion_rejected'",
    );
    assert.deepEqual(audit, [{ entity_id: request.id }]);
    // A new request is possible once the previous one is decided.
    await requestPromotion();
  });

  void it('lets only the owner cancel a pending request', async () => {
    const request = await requestPromotion();
    assert.equal((await valideur.post(`/api/role-promotions/${request.id}/cancel`)).status, 404);
    const cancelled = await demandeur.post(`/api/role-promotions/${request.id}/cancel`);
    assert.equal((cancelled.body as RolePromotionRequest).status, 'cancelled');
    assert.equal((await demandeur.post(`/api/role-promotions/${request.id}/cancel`)).status, 409);
    const approve = await valideur.post(`/api/role-promotions/${request.id}/approve`);
    assert.equal(errorCode(approve.body), 'PROMOTION_DECIDED');
    await requestPromotion();
  });

  void it('answers 404 for an unknown request and 400 for a malformed id', async () => {
    const unknown = await valideur.post(
      '/api/role-promotions/00000000-0000-4000-8000-000000000000/approve',
    );
    assert.equal(unknown.status, 404);
    assert.equal((await valideur.post('/api/role-promotions/nope/approve')).status, 400);
  });
});
