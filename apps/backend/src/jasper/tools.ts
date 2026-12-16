/**
 * Tools exposed to the LLM. Two families only:
 * - read: query MySQL for real, return scrubbed, compact rows;
 * - draft: compute a before/after preview and keep it in RAM. Nothing is ever written: the user
 *   applies it (a reservation draft is submitted as the user's own request).
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import type {
  Environment,
  JasperDraftFields,
  JasperDraftKind,
  JasperDraftPreview,
  Occupation,
  OccupationType,
  ReservationDraftBody,
  Role,
} from '@eenv/shared';
import { createReservationSchema } from '@eenv/shared/reservations';
import {
  getOccupationById,
  listOccupations,
  type OccupationFilter,
} from '../modules/occupations/occupations.repository.js';
import { ENV_CODE, TYPE_CODE } from '../modules/occupations/occupations.query.js';
import { APPROVED_OCCUPATION_TYPE } from '../reservations/service.js';
import { dayPeriod, suggestEnvironments } from '../reservations/suggest.js';
import type { ToolDeclaration } from './llm.js';
import type { Scrubber } from './scrubber.js';

export const MAX_OCCUPATIONS_PER_CALL = 20;
const DAY_MS = 86_400_000;

export interface Catalog {
  environments: Environment[];
  types: OccupationType[];
  /** Active labels of the demandeur form's lists. */
  teams: string[];
  testTypes: string[];
}

export interface ToolContext {
  pool: Pool;
  scrubber: Scrubber;
  catalog: Catalog;
  /** Start of "today" (UTC midnight), default lower bound of searches. */
  today: string;
  /** Role of the user talking to Jasper: a valideur creates occupations, not requests. */
  role: Role;
}

export interface DraftAction {
  id: string;
  kind: JasperDraftKind;
  occupationId: string | null;
  preview: JasperDraftPreview;
  createdAt: Date;
}

type ToolResult = Record<string, unknown>;

export type ToolOutcome =
  | { kind: 'read'; result: ToolResult; count: number; occupationIds: string[] }
  | { kind: 'draft'; result: ToolResult; draft: DraftAction }
  | { kind: 'error'; result: ToolResult; internal?: string };

// ---------------------------------------------------------------------------
// Declarations (JSON schema sent to the model)
// ---------------------------------------------------------------------------

const DATE = { type: 'string', format: 'date', description: 'Jour au format YYYY-MM-DD' } as const;
const ENV_CODES = {
  type: 'array',
  items: { type: 'string' },
  description: 'Codes d’environnement (ex. FORM, PERF)',
} as const;

export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: 'search_occupations',
    description:
      'Recherche les occupations actives qui chevauchent une période. Sans start_date, la ' +
      `recherche part d’aujourd’hui. ${MAX_OCCUPATIONS_PER_CALL} résultats au plus.`,
    parameters: {
      type: 'object',
      properties: {
        env_codes: ENV_CODES,
        start_date: { ...DATE, description: 'Premier jour de la période (inclus)' },
        end_date: { ...DATE, description: 'Dernier jour de la période (inclus)' },
        type_codes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Codes de type d’occupation (ex. preparation)',
        },
        limit: { type: 'integer', minimum: 1, maximum: MAX_OCCUPATIONS_PER_CALL },
      },
    },
  },
  {
    name: 'get_env_status',
    description: 'État d’un environnement un jour donné : libre ou occupé, et par quoi.',
    parameters: {
      type: 'object',
      properties: { env_code: { type: 'string' }, at_date: DATE },
      required: ['env_code', 'at_date'],
    },
  },
  {
    name: 'draft_update_occupation',
    description:
      'Prépare (sans l’appliquer) une modification d’occupation existante. L’id doit venir ' +
      'd’un résultat de search_occupations ou get_env_status.',
    parameters: {
      type: 'object',
      properties: {
        occupation_id: { type: 'string' },
        patch: {
          type: 'object',
          description: 'Champs à modifier uniquement. end_date est le dernier jour inclus.',
          properties: {
            start_date: DATE,
            end_date: DATE,
            title: { type: 'string' },
            description: { type: 'string' },
            env_code: { type: 'string' },
            type_code: { type: 'string' },
          },
        },
      },
      required: ['occupation_id', 'patch'],
    },
  },
  {
    name: 'draft_create_occupation',
    description:
      'Prépare (sans l’appliquer) une nouvelle occupation. end est le dernier jour inclus.',
    parameters: {
      type: 'object',
      properties: {
        env_code: { type: 'string' },
        type_code: { type: 'string' },
        start: DATE,
        end: DATE,
        title: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['env_code', 'type_code', 'start', 'end', 'title'],
    },
  },
  {
    name: 'draft_cancel_occupation',
    description:
      'Prépare (sans l’appliquer) l’annulation d’une occupation existante, avec un motif.',
    parameters: {
      type: 'object',
      properties: { occupation_id: { type: 'string' }, reason: { type: 'string' } },
      required: ['occupation_id', 'reason'],
    },
  },
  {
    name: 'draft_create_reservation_request',
    description:
      'Prépare (sans l’envoyer) une demande de réservation d’environnement, que l’utilisateur ' +
      'soumettra lui-même. Sans env_code, l’environnement libre le moins chargé est suggéré. ' +
      'end est le dernier jour inclus.',
    parameters: {
      type: 'object',
      properties: {
        test_type: {
          type: 'string',
          description: 'Type de test, libellé exact de la liste (ex. « Recette fonctionnelle »)',
        },
        team_name: { type: 'string', description: 'Équipe, libellé exact de la liste' },
        needs_performance: {
          type: 'boolean',
          description: 'Besoin de performances (tir, volumes)',
        },
        project_name: { type: 'string', description: 'Optionnel : nom de la campagne' },
        env_code: { type: 'string', description: 'Optionnel : à omettre pour la suggestion' },
        start: DATE,
        end: DATE,
        mep_date: { ...DATE, description: 'Date de mise en production, si connue' },
        apps_versions_free_text: { type: 'string', description: 'Applications et versions' },
        note: { type: 'string' },
      },
      required: ['test_type', 'team_name', 'start', 'end'],
    },
  },
];

// ---------------------------------------------------------------------------
// Argument validation
// ---------------------------------------------------------------------------

const isoDate = z.iso.date();
const envCode = z.string().trim().toUpperCase().regex(ENV_CODE);
const typeCode = z.string().trim().toLowerCase().regex(TYPE_CODE);
const occupationId = z
  .string()
  .trim()
  .regex(/^[0-9a-f-]{36}$/i, 'identifiant invalide');
const title = z.string().trim().min(1).max(255);
const description = z.string().trim().max(2000);

const searchArgs = z.object({
  env_codes: z.array(envCode).max(30).optional(),
  start_date: isoDate.optional(),
  end_date: isoDate.optional(),
  type_codes: z.array(typeCode).max(20).optional(),
  limit: z.number().int().min(1).max(MAX_OCCUPATIONS_PER_CALL).optional(),
});

const envStatusArgs = z.object({ env_code: envCode, at_date: isoDate });

const updateArgs = z.object({
  occupation_id: occupationId,
  patch: z
    .object({
      start_date: isoDate.optional(),
      end_date: isoDate.optional(),
      title: title.optional(),
      description: description.optional(),
      env_code: envCode.optional(),
      type_code: typeCode.optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, 'patch vide'),
});

const createArgs = z.object({
  env_code: envCode,
  type_code: typeCode,
  start: isoDate,
  end: isoDate,
  title,
  description: description.optional(),
});

const cancelArgs = z.object({
  occupation_id: occupationId,
  reason: z.string().trim().min(1).max(500),
});

const reservationArgs = z.object({
  project_name: z.string().optional(),
  team_name: z.string(),
  test_type: z.string(),
  needs_performance: z.boolean().optional(),
  env_code: envCode.optional(),
  start: isoDate,
  end: isoDate,
  mep_date: isoDate.optional(),
  apps_versions_free_text: z.string().optional(),
  note: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dayStart(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function nextDay(date: string): Date {
  return new Date(dayStart(date).getTime() + DAY_MS);
}

function failure(error: string, extra: ToolResult = {}): ToolOutcome {
  return { kind: 'error', result: { error, ...extra } };
}

function toLlmOccupation(occupation: Occupation, scrubber: Scrubber): ToolResult {
  const o = scrubber.scrubOccupation(occupation);
  return {
    id: o.id,
    env: o.environment.code,
    type: o.type.code,
    application: o.application?.code ?? null,
    start_date: o.startAt.slice(0, 10),
    end_date: lastDay(o),
    title: o.title,
    description: o.description,
    requester: o.requesterLabel ?? o.requesterUpn,
    author: o.authorUpn,
  };
}

/** Error outcome when the model used a code absent from the catalog (never guess one). */
function unknownCodes(
  catalog: Catalog,
  envCodes: readonly string[] = [],
  typeCodes: readonly string[] = [],
): ToolOutcome | null {
  const envs = new Set(catalog.environments.map((e) => e.code));
  const types = new Set(catalog.types.map((t) => t.code));
  const badEnvs = envCodes.filter((code) => !envs.has(code));
  const badTypes = typeCodes.filter((code) => !types.has(code));
  if (badEnvs.length === 0 && badTypes.length === 0) return null;
  return failure('Code inconnu : utilise uniquement les codes listés.', {
    ...(badEnvs.length > 0 && { unknown_env_codes: badEnvs, known_env_codes: [...envs] }),
    ...(badTypes.length > 0 && { unknown_type_codes: badTypes, known_type_codes: [...types] }),
  });
}

/** Inclusive last day: the day of the instant just before the exclusive end (as the edit form). */
function lastDay(occupation: Occupation): string {
  return new Date(Date.parse(occupation.endAt) - 1).toISOString().slice(0, 10);
}

function fieldsOf(occupation: Occupation): JasperDraftFields {
  return {
    envCode: occupation.environment.code,
    typeCode: occupation.type.code,
    typeLabel: occupation.type.label,
    startDate: occupation.startAt.slice(0, 10),
    endDate: lastDay(occupation),
    title: occupation.title,
    description: occupation.description,
    status: occupation.status,
  };
}

function typeLabel(catalog: Catalog, code: string): string {
  return catalog.types.find((t) => t.code === code)?.label ?? code;
}

function scrubFields(fields: JasperDraftFields | null, scrubber: Scrubber): ToolResult | null {
  if (fields === null) return null;
  return {
    ...fields,
    title: scrubber.scrubText(fields.title),
    description: fields.description === null ? null : scrubber.scrubText(fields.description),
  };
}

function draftOutcome(
  ctx: ToolContext,
  kind: JasperDraftKind,
  occupationIdValue: string | null,
  preview: JasperDraftPreview,
): ToolOutcome {
  const draft: DraftAction = {
    id: randomUUID(),
    kind,
    occupationId: occupationIdValue,
    preview,
    createdAt: new Date(),
  };
  return {
    kind: 'draft',
    draft,
    result: {
      action_id: draft.id,
      status:
        'brouillon affiché à l’utilisateur, en attente de sa validation (rien n’est appliqué)',
      before: scrubFields(preview.before, ctx.scrubber),
      after: scrubFields(preview.after, ctx.scrubber),
    },
  };
}

async function activeOccupation(ctx: ToolContext, id: string): Promise<Occupation | null> {
  const occupation = await getOccupationById(ctx.pool, id);
  return occupation?.status === 'active' ? occupation : null;
}

// ---------------------------------------------------------------------------
// Executors
// ---------------------------------------------------------------------------

async function searchOccupations(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const args = searchArgs.parse(raw);
  const unknown = unknownCodes(ctx.catalog, args.env_codes, args.type_codes);
  if (unknown) return unknown;
  // Without start_date the search starts today: an end in the past would query an empty
  // "tomorrow → yesterday" range and wrongly report the environment as free.
  if (args.end_date !== undefined && args.end_date < (args.start_date ?? ctx.today)) {
    return failure('La fin précède le début (sans start_date, la recherche part d’aujourd’hui).');
  }
  const limit = args.limit ?? MAX_OCCUPATIONS_PER_CALL;
  const filter: OccupationFilter = {
    from: dayStart(args.start_date ?? ctx.today),
    ...(args.end_date !== undefined && { to: nextDay(args.end_date) }),
    // The catalog holds active environments only: a deactivated one stays out of Jasper.
    envCodes: args.env_codes ?? ctx.catalog.environments.map((e) => e.code),
    ...(args.type_codes !== undefined && { typeCodes: args.type_codes }),
    limit: limit + 1,
  };
  const rows = await listOccupations(ctx.pool, filter);
  const page = rows.slice(0, limit);
  return {
    kind: 'read',
    count: page.length,
    occupationIds: page.map((o) => o.id),
    result: {
      count: page.length,
      truncated: rows.length > limit,
      occupations: page.map((o) => toLlmOccupation(o, ctx.scrubber)),
    },
  };
}

async function getEnvStatus(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const args = envStatusArgs.parse(raw);
  const unknown = unknownCodes(ctx.catalog, [args.env_code]);
  if (unknown) return unknown;
  const rows = await listOccupations(ctx.pool, {
    from: dayStart(args.at_date),
    to: nextDay(args.at_date),
    envCodes: [args.env_code],
    limit: MAX_OCCUPATIONS_PER_CALL,
  });
  return {
    kind: 'read',
    count: rows.length,
    occupationIds: rows.map((o) => o.id),
    result: {
      env: args.env_code,
      date: args.at_date,
      status: rows.length === 0 ? 'libre' : 'occupé',
      occupations: rows.map((o) => toLlmOccupation(o, ctx.scrubber)),
    },
  };
}

async function draftUpdate(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const { occupation_id: id, patch } = updateArgs.parse(raw);
  const unknown = unknownCodes(
    ctx.catalog,
    patch.env_code === undefined ? [] : [patch.env_code],
    patch.type_code === undefined ? [] : [patch.type_code],
  );
  if (unknown) return unknown;
  const occupation = await activeOccupation(ctx, id);
  if (!occupation) return failure(`Aucune campagne active avec l’id ${id}.`);

  const before = fieldsOf(occupation);
  const restore = (text: string) => ctx.scrubber.restore(text);
  const after: JasperDraftFields = {
    ...before,
    ...(patch.start_date !== undefined && { startDate: patch.start_date }),
    ...(patch.end_date !== undefined && { endDate: patch.end_date }),
    ...(patch.title !== undefined && { title: restore(patch.title) }),
    ...(patch.description !== undefined && { description: restore(patch.description) }),
    ...(patch.env_code !== undefined && { envCode: patch.env_code }),
    ...(patch.type_code !== undefined && {
      typeCode: patch.type_code,
      typeLabel: typeLabel(ctx.catalog, patch.type_code),
    }),
  };
  if (after.endDate < after.startDate) return failure('La fin précède le début.');
  if (JSON.stringify(after) === JSON.stringify(before)) return failure('Le patch ne change rien.');
  return draftOutcome(ctx, 'update', id, {
    before,
    after,
    summary: `Modifier « ${before.title} » (${before.envCode})`,
  });
}

function draftCreate(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const args = createArgs.parse(raw);
  const unknown = unknownCodes(ctx.catalog, [args.env_code], [args.type_code]);
  if (unknown) return Promise.resolve(unknown);
  if (args.end < args.start) return Promise.resolve(failure('La fin précède le début.'));
  const after: JasperDraftFields = {
    envCode: args.env_code,
    typeCode: args.type_code,
    typeLabel: typeLabel(ctx.catalog, args.type_code),
    startDate: args.start,
    endDate: args.end,
    title: ctx.scrubber.restore(args.title),
    description: args.description === undefined ? null : ctx.scrubber.restore(args.description),
    status: 'active',
  };
  return Promise.resolve(
    draftOutcome(ctx, 'create', null, {
      before: null,
      after,
      summary: `Créer « ${after.title} » sur ${after.envCode}`,
    }),
  );
}

async function draftCancel(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const args = cancelArgs.parse(raw);
  const occupation = await activeOccupation(ctx, args.occupation_id);
  if (!occupation) return failure(`Aucune campagne active avec l’id ${args.occupation_id}.`);
  const before = fieldsOf(occupation);
  return draftOutcome(ctx, 'cancel', occupation.id, {
    before,
    after: { ...before, status: 'cancelled' },
    summary: `Annuler « ${before.title} » (${before.envCode})`,
    reason: ctx.scrubber.restore(args.reason),
  });
}

async function draftReservation(raw: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  if (ctx.role === 'valideur') {
    return failure(
      'Un valideur ne fait pas de demande de réservation : propose draft_create_occupation.',
    );
  }
  const args = reservationArgs.parse(raw);
  const unknown = unknownCodes(ctx.catalog, args.env_code === undefined ? [] : [args.env_code]);
  if (unknown) return unknown;
  const restore = (text: string | undefined) =>
    text === undefined ? undefined : ctx.scrubber.restore(text);
  // The rules of the form and of the API (lengths, date order): a ZodError goes back to the model.
  const input = createReservationSchema.parse({
    projectName: restore(args.project_name),
    teamName: restore(args.team_name),
    testType: args.test_type,
    needsPerformance: args.needs_performance,
    envCode: args.env_code,
    startDate: args.start,
    endDate: args.end,
    mepDate: args.mep_date,
    appsVersionsFreeText: restore(args.apps_versions_free_text),
    note: restore(args.note),
  });
  // Team and test type come from lists: name the valid labels so the model can correct itself.
  for (const [valid, label, what] of [
    [ctx.catalog.teams, input.teamName, 'Équipe'],
    [ctx.catalog.testTypes, input.testType, 'Type de test'],
  ] as const) {
    if (!valid.includes(label)) {
      return failure(`${what} « ${label} » inconnu. Valeurs possibles : ${valid.join(', ')}.`);
    }
  }
  const envCodeValue =
    input.envCode ??
    (await suggestEnvironments(ctx.pool, dayPeriod(input.startDate, input.endDate))).suggested;
  if (envCodeValue === null) return failure('Aucun environnement actif à proposer.');

  const name = input.projectName ?? input.testType;
  const reservation: ReservationDraftBody = {
    ...(input.projectName !== undefined && { projectName: input.projectName }),
    teamName: input.teamName,
    testType: input.testType,
    needsPerformance: input.needsPerformance,
    envCode: envCodeValue,
    startDate: input.startDate,
    endDate: input.endDate,
    ...(input.mepDate !== undefined && { mepDate: input.mepDate }),
    ...(input.appsVersionsFreeText !== undefined && {
      appsVersionsFreeText: input.appsVersionsFreeText,
    }),
    ...(input.note !== undefined && { note: input.note }),
  };
  return draftOutcome(ctx, 'reservation', null, {
    before: null,
    after: {
      envCode: envCodeValue,
      typeCode: APPROVED_OCCUPATION_TYPE,
      typeLabel: 'Demande',
      startDate: input.startDate,
      endDate: input.endDate,
      title: `${name} — ${input.teamName}`,
      description: input.note ?? null,
      status: 'active',
    },
    summary:
      `Demander ${envCodeValue}${input.envCode === undefined ? ' (suggéré)' : ''} ` +
      `pour « ${name} »`,
    reservation,
  });
}

const EXECUTORS: Record<string, (raw: unknown, ctx: ToolContext) => Promise<ToolOutcome>> = {
  search_occupations: searchOccupations,
  get_env_status: getEnvStatus,
  draft_update_occupation: draftUpdate,
  draft_create_occupation: draftCreate,
  draft_cancel_occupation: draftCancel,
  draft_create_reservation_request: draftReservation,
};

/** Never throws: invalid arguments and database failures go back to the model as errors. */
export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  const executor = EXECUTORS[name];
  if (!executor) return failure(`Outil inconnu : ${name}`);
  try {
    return await executor(args, ctx);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return failure('Arguments invalides', { details: z.prettifyError(err) });
    }
    return {
      kind: 'error',
      result: { error: 'Lecture en base impossible pour le moment.' },
      internal: err instanceof Error ? err.message : String(err),
    };
  }
}
