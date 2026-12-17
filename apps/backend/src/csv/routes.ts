/**
 * /api/csv — imports (valideur only) and exports; /api/me/recap. An imported file is the raw
 * request body, so no multipart parser is needed: text/csv for the CSV imports, anything for
 * the campaigns table (.xlsx or CSV). Every import is analysed first, then applied with the
 * user's decisions (review.ts). Behind requireAuth.
 */
import express, { Router, type Request, type Response } from 'express';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { currentUser, requireRole } from '../auth/rbac.js';
import { HttpError } from '../http/errors.js';
import { parisDate } from '../jasper/prompts.js';
import { parseOccupationQuery } from '../modules/occupations/occupations.query.js';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import { listApplications } from '../modules/applications/applications.repository.js';
import { listEnvironments } from '../modules/environments/environments.repository.js';
import { listOccupations } from '../modules/occupations/occupations.repository.js';
import { listOccupationTypes } from '../modules/occupationTypes/occupationTypes.repository.js';
import { listRequestOptions } from '../modules/requestOptions/requestOptions.js';
import { listVacations } from '../modules/vacations/vacations.service.js';
import { listReservations } from '../reservations/service.js';
import { occupationsCsv, recapCsv, reservationsCsv } from './export.js';
import { campaignRows, campaignTemplate, planCampaigns } from './campaigns.js';
import { planCsvOccupations, planCsvReservations } from './import.service.js';
import { decodeUtf8, parseCsv } from './parse.js';
import { reviewImport } from './review.js';
import { OCCUPATION_REQUIRED, RESERVATION_REQUIRED } from './schemas.js';
import { occupationTemplate, reservationTemplate, type TemplateLists } from './template.js';

const MAX_UPLOAD = '2mb';

const templateParams = z.object({ kind: z.enum(['occupations', 'reservation-requests']) });

/** Today's catalogue, for the drop-down lists of the templates. */
async function templateLists(pool: Pool): Promise<TemplateLists> {
  const [environments, types, applications, options] = await Promise.all([
    listEnvironments(pool),
    listOccupationTypes(pool),
    listApplications(pool),
    listRequestOptions(pool),
  ]);
  const active = environments.filter((e) => e.isActive).map((e) => e.code);
  const labels = (kind: 'team' | 'test_type') =>
    options.filter((o) => o.kind === kind && o.isActive).map((o) => o.label);
  return {
    environments: active,
    bookableEnvironments: active.filter((code) => code !== PROD_ENV_CODE),
    types: types.map((t) => t.code),
    applications: applications.filter((a) => a.isActive).map((a) => a.code),
    teams: labels('team'),
    testTypes: labels('test_type'),
  };
}

const demandeurQuery = z.object({ demandeur: z.email().toLowerCase().optional() });
const recapQuery = z.object({
  format: z.literal('csv').default('csv'),
  period_start: z.iso.date(),
  period_end: z.iso.date(),
});

/** The period and environment filters, parsed as for GET /api/occupations. */
const periodOf = ({ from, to, env }: Request['query']) => parseOccupationQuery({ from, to, env });

function sendCsv(res: Response, filename: string, text: string): void {
  res.attachment(filename).send(text); // text/csv; charset=utf-8, Content-Disposition
}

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
    const rows = csvRows(req, OCCUPATION_REQUIRED);
    await reviewImport(req, res, pool, () => planCsvOccupations(pool, currentUser(req.user), rows));
  });

  router.post('/csv/import/reservation-requests', valideurOnly, csvBody, async (req, res) => {
    const rows = csvRows(req, RESERVATION_REQUIRED);
    await reviewImport(req, res, pool, () =>
      planCsvReservations(pool, currentUser(req.user), rows),
    );
  });

  // The Excel's « Occupation des env » table: .xlsx or CSV, whatever its declared type.
  const fileBody = express.raw({ type: () => true, limit: MAX_UPLOAD });
  router.post('/csv/import/campaigns', valideurOnly, fileBody, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'EMPTY_FILE', 'Fichier vide.');
    }
    const bytes = req.body;
    await reviewImport(req, res, pool, () => planCampaigns(pool, currentUser(req.user), bytes));
  });

  router.get('/csv/templates/campaigns', valideurOnly, async (_req, res) => {
    res
      .attachment('modele-occupation-des-env.xlsx')
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(await campaignTemplate(pool));
  });

  router.get('/csv/templates/:kind', valideurOnly, async (req, res) => {
    const { kind } = templateParams.parse(req.params);
    const lists = await templateLists(pool);
    const file = kind === 'occupations' ? occupationTemplate(lists) : reservationTemplate(lists);
    res
      .attachment(`modele-import-${kind}.xlsx`)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(file);
  });

  /** The calendar as shown (period, environments, types), in the campaigns table format. */
  router.get('/csv/export/calendar', async (req, res) => {
    const filter = parseOccupationQuery(req.query);
    const day = (date: Date | undefined, shift = 0) =>
      date && new Date(date.getTime() + shift).toISOString().slice(0, 10);
    // `to` is exclusive in the filter, inclusive for vacations.
    const [from, to] = [day(filter.from), day(filter.to, -1)];
    const [occupations, vacations, environments] = await Promise.all([
      listOccupations(pool, filter),
      // Vacations are not a type: left out when the calendar is filtered on types.
      filter.typeCodes ? [] : listVacations(pool, { from, to }),
      listEnvironments(pool),
    ]);
    // Like the calendar: deactivated environments are left out, `env` narrows the rest.
    const shown = new Set(
      environments
        .filter((e) => e.isActive && (!filter.envCodes || filter.envCodes.includes(e.code)))
        .map((e) => e.code),
    );
    const rows = campaignRows(
      occupations.filter((o) => shown.has(o.environment.code)),
      vacations.filter((v) => shown.has(v.envCode)),
    );
    res
      .attachment(`calendrier-${parisDate(new Date())}.xlsx`)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(await campaignTemplate(pool, rows));
  });

  router.get('/csv/export/occupations', valideurOnly, async (req, res) => {
    const occupations = await listOccupations(pool, parseOccupationQuery(req.query));
    sendCsv(res, `occupations-${parisDate(new Date())}.csv`, occupationsCsv(occupations));
  });

  /** A demandeur gets their own requests only (listReservations enforces it). */
  router.get('/csv/export/reservations', async (req, res) => {
    const actor = currentUser(req.user);
    const { demandeur } = demandeurQuery.parse(req.query);
    const reservations = await listReservations(pool, actor, {
      ...periodOf(req.query),
      // Ignored for a demandeur, whose own requests are the only ones listed.
      demandeurEmail: actor.role === 'valideur' ? demandeur : undefined,
    });
    const scope = actor.role === 'valideur' ? 'reservations' : 'reservations-mine';
    sendCsv(res, `${scope}-${parisDate(new Date())}.csv`, reservationsCsv(reservations));
  });

  router.get('/me/recap', async (req, res) => {
    const actor = currentUser(req.user);
    const q = recapQuery.parse(req.query);
    const period = parseOccupationQuery({ from: q.period_start, to: q.period_end });
    const [reservations, occupations] = await Promise.all([
      listReservations(pool, actor, { ...period, mine: true }),
      listOccupations(pool, { ...period, personUpn: actor.email }),
    ]);
    sendCsv(
      res,
      `recap-moi-${q.period_start}-au-${q.period_end}.csv`,
      recapCsv(reservations, occupations),
    );
  });

  return router;
}
