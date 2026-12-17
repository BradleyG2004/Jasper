/**
 * One zod schema per import format: CSV columns (snake_case, as in docs/csv-formats.md) →
 * internal fields. Every cell arrives as text; blank cells count as absent.
 */
import { z } from 'zod';
import type { CreateReservationInput } from '@eenv/shared/reservations';

const DAY_MS = 86_400_000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const cell = z
  .unknown()
  .optional() // a column left out of the file is a missing key
  .transform((raw) => {
    // Drops the apostrophe our export puts before = + - @, so an export imports back as is.
    const text = typeof raw === 'string' ? raw.trim().replace(/^'(?=[=+\-@])/, '') : '';
    return text === '' ? undefined : text;
  });
const required = (column: string) =>
  cell.pipe(z.string({ error: `${column} : valeur obligatoire` }));
const optional = cell.pipe(z.string().optional());
const email = (column: string) => required(column).pipe(z.email(`${column} : email invalide`));
/** `16/12/2026` (a date cell of a French Excel saved as CSV) → `2026-12-16`; else as is. */
export function isoFromFrench(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return match ? `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}` : value;
}

const instant = (column: string) =>
  required(column)
    .transform(isoFromFrench)
    .pipe(
      z.union([z.iso.date(), z.iso.datetime({ offset: true })], {
        error: `${column} : date attendue (16/12/2026, 2026-12-16 ou 2026-12-16T08:00:00Z)`,
      }),
    );

export const OCCUPATION_COLUMNS = [
  'environment_code',
  'type_code',
  'start_at',
  'end_at',
  'title',
  'description',
  'author_email',
  'requester_email',
  'application_code',
  'status',
] as const;

/** Columns that must be in the header; the others may be left out. */
export const OCCUPATION_REQUIRED = [
  'environment_code',
  'type_code',
  'start_at',
  'end_at',
  'title',
  'author_email',
] as const;

/**
 * A date-only `start_at` starts at 00:00 UTC; a date-only `end_at` includes that whole day.
 * Datetimes are taken as they are (`end_at` exclusive, as stored).
 */
function toInstant(value: string, bound: 'start' | 'end'): Date {
  if (!DATE_ONLY.test(value)) return new Date(value);
  const midnight = Date.parse(`${value}T00:00:00Z`);
  return new Date(bound === 'end' ? midnight + DAY_MS : midnight);
}

export const occupationRowSchema = z
  .object({
    environment_code: required('environment_code').transform((code) => code.toUpperCase()),
    type_code: required('type_code').transform((code) => code.toLowerCase()),
    start_at: instant('start_at'),
    end_at: instant('end_at'),
    title: required('title').pipe(z.string().max(255, 'title : 255 caractères maximum')),
    description: cell.pipe(
      z.string().max(5000, 'description : 5000 caractères maximum').optional(),
    ),
    author_email: email('author_email').transform((value) => value.toLowerCase()),
    requester_email: cell.pipe(z.email('requester_email : email invalide').optional()),
    application_code: cell.transform((code) => code?.toUpperCase()),
    status: cell.pipe(
      z.enum(['active', 'cancelled'], { error: 'status : active ou cancelled' }).default('active'),
    ),
  })
  .transform((row) => ({
    ...row,
    requester_email: row.requester_email?.toLowerCase(),
    start: toInstant(row.start_at, 'start'),
    end: toInstant(row.end_at, 'end'),
  }))
  .refine((row) => row.end > row.start, { error: 'end_at doit suivre start_at' });

export type OccupationRow = z.output<typeof occupationRowSchema>;

export const RESERVATION_COLUMNS = [
  'demandeur_email',
  'project_name',
  'team_name',
  'test_type',
  'needs_performance',
  'environment_code',
  'start_at',
  'end_at',
  'mep_date',
  'apps_versions_free_text',
  'note',
  'status',
] as const;

export const RESERVATION_REQUIRED = [
  'demandeur_email',
  'team_name',
  'test_type',
  'environment_code',
  'start_at',
  'end_at',
] as const;

/** Reservations cover whole days: only the date part of a datetime is kept. */
const day = (column: string) => instant(column).transform((value) => value.slice(0, 10));

export const reservationRowSchema = z
  .object({
    demandeur_email: email('demandeur_email').transform((value) => value.toLowerCase()),
    project_name: optional,
    team_name: required('team_name'),
    test_type: required('test_type'),
    needs_performance: cell.pipe(
      z
        .enum(['oui', 'non', 'true', 'false', '1', '0'], {
          error: 'needs_performance : oui ou non',
        })
        .optional(),
    ),
    environment_code: required('environment_code').transform((code) => code.toUpperCase()),
    start_at: day('start_at'),
    end_at: day('end_at'),
    mep_date: cell
      .pipe(z.string().optional())
      .transform((value) => (value === undefined ? undefined : isoFromFrench(value).slice(0, 10))),
    apps_versions_free_text: optional,
    note: optional,
    // Importing an approved request would also need its occupation and the conflict check.
    status: cell.pipe(
      z.enum(['pending'], { error: 'status : seul pending est importable' }).default('pending'),
    ),
  })
  .transform((row) => ({
    demandeurEmail: row.demandeur_email,
    // Checked next with createReservationSchema: the same rules as the form.
    input: {
      projectName: row.project_name,
      teamName: row.team_name,
      testType: row.test_type,
      needsPerformance: ['oui', 'true', '1'].includes(row.needs_performance ?? ''),
      envCode: row.environment_code,
      startDate: row.start_at,
      endDate: row.end_at,
      mepDate: row.mep_date,
      appsVersionsFreeText: row.apps_versions_free_text,
      note: row.note,
    } satisfies CreateReservationInput,
  }));

/** createReservationSchema field → CSV column, to report its issues in CSV terms. */
export const RESERVATION_FIELD_COLUMNS: Record<string, string> = {
  projectName: 'project_name',
  teamName: 'team_name',
  testType: 'test_type',
  needsPerformance: 'needs_performance',
  envCode: 'environment_code',
  startDate: 'start_at',
  endDate: 'end_at',
  mepDate: 'mep_date',
  appsVersionsFreeText: 'apps_versions_free_text',
  note: 'note',
};

export type ReservationRow = z.output<typeof reservationRowSchema>;

/** Zod issues as « column : message » lines, for the row report. */
export function issuesOf(error: z.ZodError, columns: Record<string, string> = {}): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    const column = columns[path] ?? path;
    return column === '' || issue.message.startsWith(`${column} :`)
      ? issue.message
      : `${column} : ${issue.message}`;
  });
}
