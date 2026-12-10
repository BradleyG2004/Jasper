/**
 * /api/csv — imports (valideur only). The file is the raw request body (Content-Type: text/csv),
 * so no multipart parser is needed. Mounted behind requireAuth.
 */
import express, { Router, type Request } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { currentUser, requireRole } from '../auth/rbac.js';
import { HttpError } from '../http/errors.js';
import { importOccupations, importReservations } from './import.service.js';
import { decodeUtf8, parseCsv } from './parse.js';
import { OCCUPATION_REQUIRED, RESERVATION_REQUIRED } from './schemas.js';

const MAX_UPLOAD = '2mb';

const importQuery = z.object({
  strict: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

function csvRows(req: Request, required: readonly string[]) {
  if (!Buffer.isBuffer(req.body)) {
    throw new HttpError(415, 'CSV_CONTENT_TYPE', 'Le fichier doit être envoyé en text/csv.');
  }
  return parseCsv(decodeUtf8(req.body), required);
}

export function csvRouter({ pool }: { pool: Pool }): Router {
  const router = Router();
  const valideurOnly = requireRole('valideur');
  const csvBody = express.raw({ type: 'text/csv', limit: MAX_UPLOAD });

  router.post('/csv/import/occupations', valideurOnly, csvBody, async (req, res) => {
    const { strict } = importQuery.parse(req.query);
    const rows = csvRows(req, OCCUPATION_REQUIRED);
    res.json(await importOccupations(pool, currentUser(req.user), rows, strict));
  });

  router.post('/csv/import/reservation-requests', valideurOnly, csvBody, async (req, res) => {
    const { strict } = importQuery.parse(req.query);
    const rows = csvRows(req, RESERVATION_REQUIRED);
    res.json(await importReservations(pool, currentUser(req.user), rows, strict));
  });

  return router;
}
