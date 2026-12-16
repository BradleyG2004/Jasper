/** Teams and test types offered by the demandeur form: everyone reads, valideurs edit. */
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type { RequestOption, RequestOptionKind } from '@eenv/shared';
import { requestOptionInputSchema } from '@eenv/shared/reservations';
import { requireRole } from '../../auth/rbac.js';
import { HttpError } from '../../http/errors.js';

interface OptionRow extends RowDataPacket {
  id: string;
  kind: RequestOptionKind;
  label: string;
  is_active: number;
}

const toOption = (row: OptionRow): RequestOption => ({
  id: row.id,
  kind: row.kind,
  label: row.label,
  isActive: row.is_active === 1,
});

export async function listRequestOptions(db: Pool | PoolConnection): Promise<RequestOption[]> {
  const [rows] = await db.query<OptionRow[]>(
    'SELECT id, kind, label, is_active FROM eenv_request_options ORDER BY kind, sort_order, label',
  );
  return rows.map(toOption);
}

/** 400 unless `label` is an active option of that kind (the form only offers those). */
export async function requireActiveOption(
  db: Pool | PoolConnection,
  kind: RequestOptionKind,
  label: string,
): Promise<void> {
  const [rows] = await db.query<OptionRow[]>(
    'SELECT id FROM eenv_request_options WHERE kind = ? AND label = ? AND is_active = 1',
    [kind, label],
  );
  if (rows.length === 0) {
    const what = kind === 'team' ? 'Équipe' : 'Type de test';
    throw new HttpError(400, 'UNKNOWN_OPTION', `${what} « ${label} » absent de la liste.`);
  }
}

const idParams = z.object({ id: z.uuid() });
const activeBody = z.object({ isActive: z.boolean() });

export function requestOptionsRouter({ pool }: { pool: Pool }): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');

  router.get('/request-options', async (_req, res) => {
    res.json(await listRequestOptions(pool));
  });

  router.post('/request-options', valideurOnly, async (req, res) => {
    const { kind, label } = requestOptionInputSchema.parse(req.body);
    const id = randomUUID();
    try {
      await pool.execute(
        `INSERT INTO eenv_request_options (id, kind, label, sort_order)
         SELECT ?, ?, ?, COALESCE(MAX(sort_order), 0) + 10 FROM eenv_request_options WHERE kind = ?`,
        [id, kind, label, kind],
      );
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') {
        throw new HttpError(409, 'DUPLICATE', `« ${label} » existe déjà.`);
      }
      throw err;
    }
    res.status(201).json({ id, kind, label, isActive: true } satisfies RequestOption);
  });

  // Options are retired, never deleted: requests keep the label they were made with.
  router.patch('/request-options/:id', valideurOnly, async (req, res) => {
    const { id } = idParams.parse(req.params);
    const { isActive } = activeBody.parse(req.body);
    const [result] = await pool.execute<ResultSetHeader>(
      'UPDATE eenv_request_options SET is_active = ? WHERE id = ?',
      [isActive, id],
    );
    if (result.affectedRows === 0) throw new HttpError(404, 'NOT_FOUND', 'Option introuvable.');
    res.status(204).end();
  });

  return router;
}
