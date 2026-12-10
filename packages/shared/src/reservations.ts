// Reservation request and catalog payload rules, shared by the API (validation) and the UI
// (live feedback). Runtime code: imported as `@eenv/shared/reservations`.
import { z } from 'zod';

/** `YYYY-MM-DD`. Reservations cover whole days; the end day is inclusive. */
export const daySchema = z.iso.date('Date invalide');

const name = z.string().trim().min(3, '3 caractères minimum').max(120, '120 caractères maximum');

/** Optional free text: blank counts as absent. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères maximum`)
    .optional()
    .transform((value) => (value === '' ? undefined : value));

export const envCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,32}$/, 'Code d’environnement invalide');

export const applicationCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{1,59}$/, 'Code : 2 à 60 caractères, lettres, chiffres, - ou _');

const endAfterStart = (value: { startDate: string; endDate: string }) =>
  value.endDate >= value.startDate;
const END_BEFORE_START = { path: ['endDate'], message: 'La fin précède le début' };

export const createReservationSchema = z
  .object({
    projectName: name,
    teamName: name,
    /** Absent: the API takes its suggestion (least loaded free environment). */
    envCode: envCodeSchema.optional(),
    startDate: daySchema,
    endDate: daySchema,
    mepDate: daySchema.optional(),
    appsVersionsFreeText: optionalText(500),
    apps: z
      .array(z.object({ appCode: applicationCodeSchema, versionId: z.uuid().optional() }))
      .max(20, '20 applications maximum')
      .default([]),
    note: optionalText(2000),
  })
  .refine(endAfterStart, END_BEFORE_START);

export const approveReservationSchema = z.object({
  reason: optionalText(500),
  /** Required to approve despite overlapping occupations. */
  force: z.boolean().default(false),
});

export const suggestEnvSchema = z
  .object({ startDate: daySchema, endDate: daySchema })
  .refine(endAfterStart, END_BEFORE_START);

export const applicationInputSchema = z.object({
  code: applicationCodeSchema,
  label: z.string().trim().min(2, '2 caractères minimum').max(255),
  trigram: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, '3 lettres')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  description: optionalText(2000),
});

/** PATCH replaces every editable field: an absent optional field is cleared. */
export const applicationUpdateSchema = applicationInputSchema.omit({ code: true });

export const versionInputSchema = z.object({
  versionLabel: z.string().trim().min(1, 'Version requise').max(60, '60 caractères maximum'),
  releasedAt: daySchema.optional().or(z.literal('').transform(() => undefined)),
});

export type CreateReservationInput = z.input<typeof createReservationSchema>;
export type ApplicationInput = z.input<typeof applicationInputSchema>;
export type VersionInput = z.input<typeof versionInputSchema>;

const typeCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{1,64}$/, 'Type invalide');
const titleSchema = z
  .string()
  .trim()
  .min(1, 'Titre obligatoire')
  .max(255, '255 caractères maximum');

/** POST /api/occupations (valideur): whole days, the end day included. */
export const occupationCreateSchema = z
  .object({
    envCode: envCodeSchema,
    typeCode: typeCodeSchema,
    startDate: daySchema,
    endDate: daySchema,
    title: titleSchema,
    description: optionalText(5000),
    /** Blank counts as absent. */
    requesterUpn: z
      .union([z.literal(''), z.email('Email invalide').toLowerCase()])
      .optional()
      .transform((value) => (value === '' ? undefined : value)),
    /** Where the occupation was prepared, for the audit and the `source` column. */
    source: z.enum(['ui', 'jasper']).default('ui'),
    /** Required to save despite overlapping occupations. */
    force: z.boolean().default(false),
  })
  .refine(endAfterStart, END_BEFORE_START);

export type OccupationCreateInput = z.input<typeof occupationCreateSchema>;

/**
 * PATCH /api/occupations/:id (valideur). Absent fields are kept. Dates are inclusive days and
 * go together; giving them makes the occupation all-day.
 */
export const occupationPatchSchema = z
  .object({
    envCode: envCodeSchema.optional(),
    typeCode: typeCodeSchema.optional(),
    startDate: daySchema.optional(),
    endDate: daySchema.optional(),
    title: titleSchema.optional(),
    /** `null` or blank clears it. */
    description: z
      .string()
      .trim()
      .max(5000, '5000 caractères maximum')
      .nullable()
      .optional()
      .transform((value) => (value === '' ? null : value)),
    requesterUpn: z.email('Email invalide').toLowerCase().nullable().optional(),
    status: z.enum(['active', 'cancelled']).optional(),
    /** Why, for the audit log (a cancellation, an override). */
    reason: optionalText(500),
    /** Required to save despite overlapping occupations. */
    force: z.boolean().default(false),
  })
  .refine((value) => (value.startDate === undefined) === (value.endDate === undefined), {
    path: ['endDate'],
    error: 'Début et fin vont ensemble',
  })
  .refine(
    (value) => !value.startDate || !value.endDate || value.endDate >= value.startDate,
    END_BEFORE_START,
  );

export type OccupationPatch = z.input<typeof occupationPatchSchema>;
