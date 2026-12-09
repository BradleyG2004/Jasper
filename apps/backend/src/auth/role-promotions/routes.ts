/**
 * /api/role-promotions — a demandeur asks to become valideur, a valideur decides.
 * Mounted behind requireAuth.
 */
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type { RolePromotionRequest, RolePromotionStatus, User } from '@eenv/shared';
import { reasonSchema } from '@eenv/shared/auth';
import { writeAudit } from '../../audit.js';
import { isDuplicateKey, withTransaction } from '../../db/transaction.js';
import type { EmailNotifier } from '../../email.js';
import { HttpError } from '../../http/errors.js';
import { requireRole } from '../rbac.js';

interface RequestRow extends RowDataPacket {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  reason: string;
  status: RolePromotionStatus;
  decision_reason: string | null;
  decided_at: Date | null;
  created_at: Date;
}

const SELECT_REQUESTS = `
  SELECT r.id, r.user_id, u.email, u.display_name, r.reason, r.status, r.decision_reason,
         r.decided_at, r.created_at
  FROM eenv_role_promotion_requests r JOIN eenv_users u ON u.id = r.user_id`;

const idParam = z.object({ id: z.uuid() });
const listQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
});

function toDto(row: RequestRow): RolePromotionRequest {
  return {
    id: row.id,
    user: { id: row.user_id, email: row.email, displayName: row.display_name },
    reason: row.reason,
    status: row.status,
    decisionReason: row.decision_reason,
    decidedAt: row.decided_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}

function currentUser(user: User | undefined): User {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Connexion requise.');
  return user;
}

async function findRequest(db: Pool | PoolConnection, id: string, lock = false) {
  const [rows] = await db.query<RequestRow[]>(
    `${SELECT_REQUESTS} WHERE r.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Demande introuvable.');
  return row;
}

function assertPending(row: RequestRow): void {
  if (row.status !== 'pending') {
    throw new HttpError(409, 'PROMOTION_DECIDED', 'Cette demande a déjà été traitée.');
  }
}

export interface RolePromotionDeps {
  pool: Pool;
  notifier: EmailNotifier;
}

export function rolePromotionsRouter({ pool, notifier }: RolePromotionDeps): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');

  /** Locks the pending request, applies `decide` in a transaction, returns the updated row. */
  async function decide(
    id: string,
    decider: User,
    work: (conn: PoolConnection, row: RequestRow) => Promise<void>,
  ): Promise<RolePromotionRequest> {
    await withTransaction(pool, async (conn) => {
      const row = await findRequest(conn, id, true);
      assertPending(row);
      if (row.user_id === decider.id) {
        throw new HttpError(403, 'FORBIDDEN', 'Impossible de traiter ta propre demande.');
      }
      await work(conn, row);
    });
    return toDto(await findRequest(pool, id));
  }

  router.post('/role-promotions', async (req, res) => {
    const user = currentUser(req.user);
    const { reason } = z.object({ reason: reasonSchema }).parse(req.body);
    if (user.role === 'valideur') {
      throw new HttpError(409, 'ALREADY_VALIDEUR', 'Tu es déjà valideur.');
    }
    const id = randomUUID();
    try {
      await pool.execute(
        'INSERT INTO eenv_role_promotion_requests (id, user_id, reason) VALUES (?, ?, ?)',
        [id, user.id, reason],
      );
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new HttpError(409, 'PROMOTION_PENDING', 'Tu as déjà une demande en attente.');
      }
      throw err;
    }
    res.status(201).json(toDto(await findRequest(pool, id)));
  });

  /** The caller's latest request, or null. */
  router.get('/role-promotions/mine', async (req, res) => {
    const user = currentUser(req.user);
    const [rows] = await pool.query<RequestRow[]>(
      `${SELECT_REQUESTS} WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 1`,
      [user.id],
    );
    res.json(rows[0] ? toDto(rows[0]) : null);
  });

  router.get('/role-promotions', valideurOnly, async (req, res) => {
    const { status } = listQuery.parse(req.query);
    const [rows] = await pool.query<RequestRow[]>(
      `${SELECT_REQUESTS} ${status ? 'WHERE r.status = ?' : ''} ORDER BY r.created_at`,
      status ? [status] : [],
    );
    res.json(rows.map(toDto));
  });

  router.post('/role-promotions/:id/approve', valideurOnly, async (req, res) => {
    const decider = currentUser(req.user);
    const { id } = idParam.parse(req.params);
    const request = await decide(id, decider, async (conn, row) => {
      await conn.execute(
        `UPDATE eenv_role_promotion_requests
         SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ?`,
        [decider.id, new Date(), id],
      );
      await conn.execute("UPDATE eenv_users SET role = 'valideur' WHERE id = ?", [row.user_id]);
      await writeAudit(conn, {
        entityType: 'user',
        entityId: row.user_id,
        action: 'role_promoted',
        actor: decider.email,
        before: { role: 'demandeur' },
        after: { role: 'valideur', requestId: id },
      });
    });
    await notifier.send({
      to: request.user.email,
      subject: 'Ta demande pour devenir valideur est acceptée',
      text: `Bonjour ${request.user.displayName},\n\n${decider.displayName} a accepté ta demande : tu es maintenant valideur.`,
    });
    res.json(request);
  });

  router.post('/role-promotions/:id/reject', valideurOnly, async (req, res) => {
    const decider = currentUser(req.user);
    const { id } = idParam.parse(req.params);
    const { reason } = z.object({ reason: reasonSchema }).parse(req.body);
    const request = await decide(id, decider, async (conn, row) => {
      await conn.execute(
        `UPDATE eenv_role_promotion_requests
         SET status = 'rejected', decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ?`,
        [decider.id, new Date(), reason, id],
      );
      await writeAudit(conn, {
        entityType: 'role_promotion_request',
        entityId: id,
        action: 'role_promotion_rejected',
        actor: decider.email,
        after: { userId: row.user_id, reason },
      });
    });
    await notifier.send({
      to: request.user.email,
      subject: 'Ta demande pour devenir valideur est refusée',
      text: `Bonjour ${request.user.displayName},\n\n${decider.displayName} a refusé ta demande.\n\nMotif : ${reason}`,
    });
    res.json(request);
  });

  router.post('/role-promotions/:id/cancel', async (req, res) => {
    const user = currentUser(req.user);
    const { id } = idParam.parse(req.params);
    const row = await findRequest(pool, id);
    // Someone else's request does not exist, as far as this caller knows.
    if (row.user_id !== user.id) throw new HttpError(404, 'NOT_FOUND', 'Demande introuvable.');
    assertPending(row);
    await pool.execute(
      "UPDATE eenv_role_promotion_requests SET status = 'cancelled' WHERE id = ? AND status = 'pending'",
      [id],
    );
    res.json(toDto(await findRequest(pool, id)));
  });

  return router;
}
