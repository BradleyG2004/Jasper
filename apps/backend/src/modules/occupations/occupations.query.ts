import { z } from 'zod';
import type { OccupationFilter } from './occupations.repository.js';

const DAY_MS = 86_400_000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
/** Code formats shared by the API query parser and the Jasper tools. */
export const ENV_CODE = /^[A-Z0-9_-]{1,32}$/;
export const TYPE_CODE = /^[a-z0-9_]{1,64}$/;

/** Comma-separated list → trimmed, non-empty items, normalised by `normalise`. */
function csv(normalise: (item: string) => string) {
  return z
    .string()
    .optional()
    .transform((raw) =>
      raw
        ?.split(',')
        .map((item) => normalise(item.trim()))
        .filter((item) => item !== ''),
    );
}

const boundSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

/**
 * Parses `from` / `to` bounds. A date-only `to` is inclusive of that whole day
 * (`to=2026-11-30` covers the 30th), so it is turned into the next midnight UTC.
 */
function toInstant(value: string, bound: 'from' | 'to'): Date {
  if (!DATE_ONLY.test(value)) return new Date(value);
  const midnight = new Date(`${value}T00:00:00Z`);
  return bound === 'to' ? new Date(midnight.getTime() + DAY_MS) : midnight;
}

const querySchema = z
  .object({
    from: boundSchema.optional(),
    to: boundSchema.optional(),
    env: csv((code) => code.toUpperCase()).pipe(
      z.array(z.string().regex(ENV_CODE, 'invalid environment code')).optional(),
    ),
    type: csv((code) => code.toLowerCase()).pipe(
      z.array(z.string().regex(TYPE_CODE, 'invalid occupation type code')).optional(),
    ),
  })
  .transform((q): OccupationFilter => ({
    ...(q.from !== undefined && { from: toInstant(q.from, 'from') }),
    ...(q.to !== undefined && { to: toInstant(q.to, 'to') }),
    ...(q.env !== undefined && { envCodes: q.env }),
    ...(q.type !== undefined && { typeCodes: q.type }),
  }))
  .refine((f) => !f.from || !f.to || f.from < f.to, {
    error: '`from` must be before `to`',
    path: ['from'],
  });

/** Throws a ZodError (→ 400) on invalid input. */
export function parseOccupationQuery(query: unknown): OccupationFilter {
  return querySchema.parse(query);
}
