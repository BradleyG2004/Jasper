/** CSV exports, in the import column formats so an export can be edited and imported back. */
import type { Occupation, ReservationRequest } from '@eenv/shared';
import { toCsv } from './parse.js';
import { OCCUPATION_COLUMNS, RESERVATION_COLUMNS } from './schemas.js';

const DAY_MS = 86_400_000;

/** Whole days become inclusive dates (as the import reads them), other periods ISO instants. */
export function csvBounds(startAt: string, endAt: string, allDay: boolean): [string, string] {
  if (!allDay) return [startAt, endAt];
  return [startAt.slice(0, 10), new Date(Date.parse(endAt) - DAY_MS).toISOString().slice(0, 10)];
}

export function occupationsCsv(occupations: Occupation[]): string {
  return toCsv(
    OCCUPATION_COLUMNS,
    occupations.map((o) => [
      o.environment.code,
      o.type.code,
      ...csvBounds(o.startAt, o.endAt, o.allDay),
      o.title,
      o.description,
      o.authorUpn,
      o.requesterUpn,
      o.application?.code,
      o.status,
    ]),
  );
}

export function reservationsCsv(reservations: ReservationRequest[]): string {
  return toCsv(
    RESERVATION_COLUMNS,
    reservations.map((r) => [
      r.demandeur.email,
      r.projectName,
      r.teamName,
      r.testType,
      r.needsPerformance ? 'oui' : 'non',
      r.environment.code,
      ...csvBounds(r.startAt, r.endAt, true),
      r.mepDate,
      r.appsVersionsFreeText,
      r.note,
      r.status,
    ]),
  );
}

const RECAP_COLUMNS = ['kind', 'environment_code', 'start_at', 'end_at', 'title', 'type', 'status'];

/** One user's requests and occupations, by start date. An approved request hides its occupation. */
export function recapCsv(reservations: ReservationRequest[], occupations: Occupation[]): string {
  const fromRequests = new Set(reservations.map((r) => r.occupationId));
  const rows = [
    ...reservations.map((r) => ({
      startAt: r.startAt,
      cells: [
        'demande',
        r.environment.code,
        ...csvBounds(r.startAt, r.endAt, true),
        `${r.projectName} — ${r.teamName}`,
        '',
        r.status,
      ],
    })),
    ...occupations
      .filter((o) => !fromRequests.has(o.id))
      .map((o) => ({
        startAt: o.startAt,
        cells: [
          'occupation',
          o.environment.code,
          ...csvBounds(o.startAt, o.endAt, o.allDay),
          o.title,
          o.type.label,
          o.status,
        ],
      })),
  ].sort((a, b) => a.startAt.localeCompare(b.startAt));
  return toCsv(
    RECAP_COLUMNS,
    rows.map((row) => row.cells),
  );
}
