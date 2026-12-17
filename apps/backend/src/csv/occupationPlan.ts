/**
 * Review of imported campaigns (CSV, or the Excel's « Occupation des env » table) against the
 * calendar: already there, same campaign with other dates, duplicate in the file, environment
 * over capacity, utilisation during an intervention. Vacations of the Excel are checked too.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { EnvVacation, ImportFailedRow, Occupation, User } from '@eenv/shared';
import { capacityLimit } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { occupationDays } from '../dashboard/compute.js';
import { HttpError } from '../http/errors.js';
import { listOccupations } from '../modules/occupations/occupations.repository.js';
import { listVacations } from '../modules/vacations/vacations.service.js';
import { ADD, flag, frDay, type ImportPlan, type PlannedItem, skipChoice } from './review.js';

const DAY_MS = 86_400_000;

export interface EnvRef {
  id: string;
  code: string;
  isActive: boolean;
  limit: number | null;
}

export interface TypeRef {
  id: string;
  code: string;
  label: string;
  category: 'utilisation' | 'intervention';
  requiresRequester: boolean;
  blocks: boolean;
}

export interface OccupationCandidate {
  rowNumber: number;
  env: EnvRef;
  type: TypeRef;
  title: string;
  start: Date;
  /** Exclusive, as stored. */
  end: Date;
  description: string | null;
  requesterUpn: string | null;
  requesterLabel: string | null;
  authorUpn: string;
  appId: string | null;
  status: 'active' | 'cancelled';
}

export interface VacationCandidate {
  rowNumber: number;
  env: EnvRef;
  /** `YYYY-MM-DD`, both inclusive. */
  startOn: string;
  endOn: string;
  reason: string;
}

interface EnvRow extends RowDataPacket {
  id: string;
  code: string;
  is_active: number;
  capacity_mode: 'shared' | 'exclusive' | null;
  max_concurrent: number | null;
}

interface TypeRow extends RowDataPacket {
  id: string;
  code: string;
  label: string;
  category: 'utilisation' | 'intervention';
  requires_requester: number;
  blocks_availability: number;
}

/** Environments and occupation types by code, loaded once per import. */
export async function loadRefs(pool: Pool) {
  const [[envs], [types]] = await Promise.all([
    pool.query<EnvRow[]>(
      'SELECT id, code, is_active, capacity_mode, max_concurrent FROM eenv_environments',
    ),
    pool.query<TypeRow[]>(
      `SELECT id, code, label, category, requires_requester, blocks_availability
         FROM eenv_occupation_types`,
    ),
  ]);
  return {
    envs: new Map<string, EnvRef>(
      envs.map((e) => [
        e.code,
        {
          id: e.id,
          code: e.code,
          isActive: e.is_active === 1,
          limit: capacityLimit({ capacityMode: e.capacity_mode, maxConcurrent: e.max_concurrent }),
        },
      ]),
    ),
    types: new Map<string, TypeRef>(
      types.map((t) => [
        t.code,
        {
          id: t.id,
          code: t.code,
          label: t.label,
          category: t.category,
          requiresRequester: t.requires_requester === 1,
          blocks: t.blocks_availability === 1,
        },
      ]),
    ),
  };
}

/** Case, accents and spaces ignored: « Lisibilité des garanties » = « lisibilite des  garanties ». */
export const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const period = (start: Date, end: Date) =>
  `du ${frDay(isoDay(start))} au ${frDay(isoDay(new Date(end.getTime() - DAY_MS)))}`;
const periodOf = (o: Occupation) => period(new Date(o.startAt), new Date(o.endAt));

/** Days [first, last] of a candidate, as occupationDays counts them. */
const daysOf = (c: { start: Date; end: Date }) =>
  occupationDays({ startAt: c.start.toISOString(), endAt: c.end.toISOString() });

interface Span {
  /** Null for a line of the file. */
  id: string | null;
  env: string;
  first: number;
  last: number;
  title: string;
  start: Date;
  end: Date;
}

/** What the file is checked against: active occupations (blocking ones by id) and vacations. */
export interface CalendarState {
  existing: readonly Occupation[];
  blocking: ReadonlySet<string>;
  vacations: readonly EnvVacation[];
}

export async function planOccupations(
  pool: Pool,
  actor: User,
  occupations: readonly OccupationCandidate[],
  vacations: readonly VacationCandidate[],
  failedRows: ImportFailedRow[],
): Promise<ImportPlan> {
  const [existing, blocking, current] = await Promise.all([
    listOccupations(pool, {}),
    listOccupations(pool, { blockingOnly: true }),
    listVacations(pool, {}),
  ]);
  const state = { existing, blocking: new Set(blocking.map((o) => o.id)), vacations: current };
  return { items: reviewOccupations(actor, state, occupations, vacations), failedRows };
}

/** The items of the review; pure, the writes run only when chosen. */
export function reviewOccupations(
  actor: User,
  { existing, blocking, vacations: currentVacations }: CalendarState,
  occupations: readonly OccupationCandidate[],
  vacations: readonly VacationCandidate[],
): PlannedItem[] {
  const exactKey = (env: string, title: string, start: Date, end: Date) =>
    `${env}|${normalize(title)}|${start.toISOString()}|${end.toISOString()}`;
  const existingExact = new Map(
    existing.map((o) => [
      exactKey(o.environment.code, o.title, new Date(o.startAt), new Date(o.endAt)),
      o,
    ]),
  );
  // An occupation the file lists with its exact dates is not a candidate for « replace ».
  const matched = new Set(
    occupations.flatMap((c) => {
      const o = existingExact.get(exactKey(c.env.code, c.title, c.start, c.end));
      return o ? [o.id] : [];
    }),
  );

  // Load per environment: existing utilisations and blocking interventions, then the file's.
  const utilisations: Span[] = [];
  const interventions: Span[] = [];
  for (const o of existing) {
    const [first, last] = occupationDays(o);
    const span = {
      id: o.id,
      env: o.environment.code,
      first,
      last,
      title: o.title,
      start: new Date(o.startAt),
      end: new Date(o.endAt),
    };
    if (o.type.category === 'utilisation') utilisations.push(span);
    else if (blocking.has(o.id)) interventions.push(span);
  }

  const items: PlannedItem[] = [];
  const seen = new Map<string, number>();
  const replacedIds = new Set<string>(); // per apply: two lines must not replace one campaign
  for (const c of occupations) {
    const key = exactKey(c.env.code, c.title, c.start, c.end);
    const item: PlannedItem = {
      key: String(c.rowNumber),
      rowNumber: c.rowNumber,
      label: `${c.env.code} · ${c.title} · ${period(c.start, c.end)}`,
      status: 'new',
      issues: [],
      choices: [],
      writes: { [ADD]: (conn) => insertOccupation(conn, actor, c) },
    };
    items.push(item);
    const twin = seen.get(key);
    if (twin !== undefined) {
      item.status = 'conflict';
      item.issues.push(`En double dans le fichier (ligne ${String(twin)})`);
      item.choices = [
        skipChoice('Ignorer le doublon'),
        { value: ADD, label: 'Importer quand même' },
      ];
      continue;
    }
    seen.set(key, c.rowNumber);
    if (existingExact.has(key)) {
      item.status = 'same';
      continue;
    }

    const namesakes = existing.filter(
      (o) =>
        o.environment.code === c.env.code &&
        normalize(o.title) === normalize(c.title) &&
        !matched.has(o.id),
    );
    if (namesakes.length > 0) {
      item.status = 'conflict';
      item.issues.push(
        `Même campagne déjà au calendrier, autres dates : ${namesakes.map(periodOf).join(' ; ')}`,
      );
      for (const o of namesakes) {
        item.choices.push({
          value: `replace:${o.id}`,
          label: `Remplacer ses dates (${periodOf(o)}) par celles du fichier`,
        });
        item.writes[`replace:${o.id}`] = (conn) =>
          replaceOccupation(conn, actor, o, c, replacedIds);
      }
      item.choices.push({ value: ADD, label: 'Ajouter en plus' }, skipChoice());
    }
    if (c.status === 'cancelled') continue;

    const replaced = new Set(namesakes.map((o) => o.id)); // its own dates do not overlap it
    const [first, last] = daysOf(c);
    const sameEnv = (s: Span) =>
      s.env === c.env.code && s.first <= last && s.last >= first && !replaced.has(s.id ?? '');
    if (c.type.category === 'utilisation') {
      const limit = c.env.limit;
      const around = utilisations.filter(sameEnv);
      if (limit !== null) {
        for (let d = first; d <= last; d++) {
          const load = 1 + around.filter((s) => s.first <= d && s.last >= d).length;
          if (load > limit) {
            flag(
              item,
              `Capacité dépassée sur ${c.env.code} : ${String(load)} utilisations le ${frDay(new Date(d * DAY_MS).toISOString().slice(0, 10))} (max ${String(limit)})`,
            );
            break;
          }
        }
      }
      const during = interventions.filter(sameEnv);
      if (during.length > 0) {
        flag(
          item,
          `Pendant une intervention : ${during
            .slice(0, 3)
            .map((s) => `${s.title} (${period(s.start, s.end)})`)
            .join(' ; ')}`,
        );
      }
      utilisations.push({
        id: null,
        env: c.env.code,
        first,
        last,
        title: c.title,
        start: c.start,
        end: c.end,
      });
    } else if (c.type.blocks) {
      interventions.push({
        id: null,
        env: c.env.code,
        first,
        last,
        title: c.title,
        start: c.start,
        end: c.end,
      });
    }
  }

  const existingVacations = new Set(
    currentVacations.map((v) => `${v.envCode}|${v.startDate}|${v.endDate}`),
  );
  for (const v of vacations) {
    const key = `${v.env.code}|${v.startOn}|${v.endOn}`;
    const item: PlannedItem = {
      key: String(v.rowNumber),
      rowNumber: v.rowNumber,
      label: `${v.env.code} · Vacation · ${v.reason} · du ${frDay(v.startOn)} au ${frDay(v.endOn)}`,
      status: existingVacations.has(key) ? 'same' : 'new',
      issues: [],
      choices: [],
      writes: { [ADD]: (conn) => insertVacation(conn, actor, v) },
    };
    const twin = seen.get(`vacation|${key}`);
    if (twin !== undefined && item.status === 'new') {
      item.status = 'conflict';
      item.issues.push(`En double dans le fichier (ligne ${String(twin)})`);
      item.choices = [
        skipChoice('Ignorer le doublon'),
        { value: ADD, label: 'Importer quand même' },
      ];
    }
    seen.set(`vacation|${key}`, v.rowNumber);
    items.push(item);
  }

  return items.sort((a, b) => a.rowNumber - b.rowNumber);
}

const isMidnight = (date: Date): boolean => date.getTime() % DAY_MS === 0;

async function insertOccupation(
  conn: PoolConnection,
  actor: User,
  c: OccupationCandidate,
): Promise<'added'> {
  const id = randomUUID();
  await conn.execute(
    `INSERT INTO eenv_occupations
       (id, environment_id, application_id, type_id, start_at, end_at, all_day, title,
        description, author_upn, requester_upn, requester_label, status, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv')`,
    [
      id,
      c.env.id,
      c.appId,
      c.type.id,
      c.start,
      c.end,
      isMidnight(c.start) && isMidnight(c.end) ? 1 : 0,
      c.title,
      c.description,
      c.authorUpn,
      c.requesterUpn,
      c.requesterLabel,
      c.status,
    ],
  );
  await writeAudit(conn, {
    entityType: 'occupation',
    entityId: id,
    action: 'create',
    actor: actor.email,
    after: { source: 'csv', envCode: c.env.code, typeCode: c.type.code, title: c.title },
  });
  return 'added';
}

/** « Replace »: the existing campaign takes the file's dates; the rest of it is kept. */
async function replaceOccupation(
  conn: PoolConnection,
  actor: User,
  before: Occupation,
  c: OccupationCandidate,
  replacedIds: Set<string>,
): Promise<'updated'> {
  if (replacedIds.has(before.id)) {
    throw new HttpError(
      409,
      'IMPORT_DECISIONS',
      `Deux lignes remplacent la même campagne « ${before.title} » : garde un seul « Remplacer ».`,
    );
  }
  replacedIds.add(before.id);
  await conn.execute(
    'UPDATE eenv_occupations SET start_at = ?, end_at = ?, all_day = ? WHERE id = ?',
    [c.start, c.end, isMidnight(c.start) && isMidnight(c.end) ? 1 : 0, before.id],
  );
  // An approved request follows its occupation, as when it is moved from the calendar.
  await conn.execute(
    `UPDATE eenv_reservation_requests r JOIN eenv_occupations o ON o.reservation_request_id = r.id
        SET r.start_at = ?, r.end_at = ? WHERE o.id = ?`,
    [c.start, c.end, before.id],
  );
  await writeAudit(conn, {
    entityType: 'occupation',
    entityId: before.id,
    action: 'update',
    actor: actor.email,
    before: { startAt: before.startAt, endAt: before.endAt },
    after: { startAt: c.start.toISOString(), endAt: c.end.toISOString(), source: 'csv' },
  });
  return 'updated';
}

async function insertVacation(
  conn: PoolConnection,
  actor: User,
  v: VacationCandidate,
): Promise<'added'> {
  const id = randomUUID();
  await conn.execute(
    `INSERT INTO eenv_env_vacations (id, environment_id, start_on, end_on, reason, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, v.env.id, v.startOn, v.endOn, v.reason, actor.id],
  );
  await writeAudit(conn, {
    entityType: 'env_vacation',
    entityId: id,
    action: 'create',
    actor: actor.email,
    after: {
      envCode: v.env.code,
      startDate: v.startOn,
      endDate: v.endOn,
      reason: v.reason,
      source: 'csv',
    },
  });
  return 'added';
}
