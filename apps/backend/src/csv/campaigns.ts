/**
 * The Excel's « Occupation des env » table (Tableau6): Env, Campagne, Début, Fin,
 * Interlocuteur, Type, Utilisation, Commentaire. Other columns (Date demande, Statut…, always
 * empty) are ignored. Type is « Utilisation » or « Intervention », or a precise type label; an
 * intervention takes the type its title starts with (« Refresh 4.45 » → Refresh) and
 * « Vacations … » becomes a vacation of the environment.
 */
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import type { EnvVacation, ImportFailedRow, Occupation, User } from '@eenv/shared';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import { HttpError } from '../http/errors.js';
import { dayPeriod } from '../reservations/suggest.js';
import {
  type EnvRef,
  loadRefs,
  normalize,
  type OccupationCandidate,
  planOccupations,
  type TypeRef,
  type VacationCandidate,
} from './occupationPlan.js';
import { cellDay, frDay, type ImportPlan, tableRows } from './review.js';
import { templateXlsx } from './template.js';

export const CAMPAIGN_SHEET = 'Occupation des env';
/** The Excel names FTPM « TST » (docs/unification.md). */
const ALIASES: Record<string, string> = { TST: 'FTPM' };
const VACATION = 'vacation';

/** Header (accents and case ignored) → field. */
const HEADERS = {
  env: 'env',
  campagne: 'title',
  debut: 'start',
  fin: 'end',
  interlocuteur: 'requester',
  type: 'type',
  utilisation: 'usage',
  commentaire: 'comment',
} as const;
type Field = (typeof HEADERS)[keyof typeof HEADERS];
const REQUIRED: readonly Field[] = ['env', 'title', 'start', 'end', 'type'];

const isDay = (value: string) => z.iso.date().safeParse(value).success;
const firstWord = (text: string) => normalize(text).split(/[\s\d(_-]/)[0] ?? '';

/** The type of a line, `vacation`, or undefined when unknown. */
export function resolveType(
  raw: string,
  title: string,
  types: ReadonlyMap<string, TypeRef>,
): TypeRef | typeof VACATION | undefined {
  const wanted = normalize(raw);
  if (/^vacations?$/.test(wanted)) return VACATION;
  if (wanted === 'intervention') {
    const word = firstWord(title);
    if (/^vacations?$/.test(word)) return VACATION;
    const precise = [...types.values()].find(
      (t) =>
        t.category === 'intervention' && t.code !== 'intervention' && firstWord(t.label) === word,
    );
    return precise ?? types.get('intervention');
  }
  return [...types.values()].find(
    (t) => normalize(t.code) === wanted || normalize(t.label) === wanted,
  );
}

export interface ParsedCampaigns {
  occupations: OccupationCandidate[];
  vacations: VacationCandidate[];
  failedRows: ImportFailedRow[];
}

/** Lines of the table, checked one by one; the header is the row with Env and Campagne. */
export function parseCampaigns(
  rows: readonly (readonly string[])[],
  refs: { envs: ReadonlyMap<string, EnvRef>; types: ReadonlyMap<string, TypeRef> },
  authorUpn: string,
): ParsedCampaigns {
  const headerAt = rows.findIndex((row) => {
    const names = row.map(normalize);
    return names.includes('env') && names.includes('campagne');
  });
  if (headerAt < 0) {
    throw new HttpError(
      400,
      'IMPORT_HEADER',
      'En-tête introuvable : le tableau doit avoir les colonnes Env, Campagne, Début, Fin et Type.',
    );
  }
  const columns = new Map<Field, number>();
  (rows[headerAt] ?? []).forEach((name, i) => {
    const field = HEADERS[normalize(name) as keyof typeof HEADERS] as Field | undefined;
    if (field && !columns.has(field)) columns.set(field, i);
  });
  const missing = REQUIRED.filter((f) => !columns.has(f));
  if (missing.length > 0) {
    const names = Object.entries(HEADERS)
      .filter(([, f]) => missing.includes(f))
      .map(([n]) => n);
    throw new HttpError(400, 'IMPORT_HEADER', `Colonnes manquantes : ${names.join(', ')}.`);
  }

  const result: ParsedCampaigns = { occupations: [], vacations: [], failedRows: [] };
  rows.slice(headerAt + 1).forEach((row, i) => {
    const rowNumber = headerAt + i + 2;
    const get = (f: Field) => {
      const at = columns.get(f);
      return at === undefined ? '' : (row[at] ?? '').trim();
    };
    if (row.every((cell) => cell.trim() === '')) return;
    const errors: string[] = [];

    const code = get('env').toUpperCase();
    const env = refs.envs.get(ALIASES[code] ?? code);
    if (code === '') errors.push('Env : obligatoire');
    else if (!env) errors.push(`Env : ${code} inconnu`);
    else if (!env.isActive) errors.push(`Env : ${code} désactivé`);

    const title = get('title').replace(/\s+/g, ' ');
    if (title === '') errors.push('Campagne : obligatoire');
    else if (title.length > 255) errors.push('Campagne : 255 caractères maximum');

    const start = cellDay(get('start'));
    const end = cellDay(get('end'));
    if (!isDay(start)) errors.push(`Début : date illisible « ${get('start')} »`);
    if (!isDay(end)) errors.push(`Fin : date illisible « ${get('end')} »`);
    else if (isDay(start) && end < start) {
      errors.push(`Fin (${frDay(end)}) avant le début (${frDay(start)})`);
    }

    const type = resolveType(get('type'), title, refs.types);
    if (!type) errors.push(`Type : « ${get('type')} » inconnu (Utilisation, Intervention…)`);

    const requester = get('requester')
      .split(/\s*\n\s*/)
      .filter(Boolean)
      .join(', ');
    const isEmail = z.email().safeParse(requester).success;
    if (requester.length > 255) errors.push('Interlocuteur : 255 caractères maximum');
    if (type && type !== VACATION) {
      if (type.requiresRequester && requester === '') {
        errors.push(`Interlocuteur : obligatoire pour ${type.label}`);
      }
      if (code === PROD_ENV_CODE && type.category === 'utilisation') {
        errors.push('Env : la production n’est pas réservable');
      }
    }
    const description =
      [get('usage'), get('comment') && `Commentaire : ${get('comment')}`]
        .filter(Boolean)
        .join('\n\n') || null;
    if ((description?.length ?? 0) > 5000) errors.push('Utilisation : 5000 caractères maximum');

    if (errors.length > 0 || !env || !type) {
      result.failedRows.push({ rowNumber, errors });
      return;
    }
    if (type === VACATION) {
      result.vacations.push({
        rowNumber,
        env,
        startOn: start,
        endOn: end,
        reason: title.slice(0, 500),
      });
      return;
    }
    result.occupations.push({
      rowNumber,
      env,
      type,
      title,
      ...dayPeriod(start, end),
      description,
      requesterUpn: isEmail ? requester.toLowerCase() : null,
      requesterLabel: isEmail || requester === '' ? null : requester,
      authorUpn,
      appId: null,
      status: 'active',
    });
  });
  return result;
}

/** The review of an uploaded « Occupation des env » table (or the whole context Excel). */
export async function planCampaigns(pool: Pool, actor: User, bytes: Buffer): Promise<ImportPlan> {
  const refs = await loadRefs(pool);
  const { occupations, vacations, failedRows } = parseCampaigns(
    tableRows(bytes, CAMPAIGN_SHEET),
    refs,
    actor.email,
  );
  return planOccupations(pool, actor, occupations, vacations, failedRows);
}

/** Empty table with the Excel's columns, the active environments and the types as lists. */
/**
 * The calendar as lines of the table (Fin inclusive, vacations as « Vacation »), sorted by
 * start: edited and imported again, unchanged lines come back « déjà présente ».
 */
export function campaignRows(
  occupations: readonly Occupation[],
  vacations: readonly EnvVacation[],
): string[][] {
  // shortcut: UTC days, so a timed campaign ending after 22:00 Paris time shifts a day; all-day ones are exact.
  const lastDay = (endAt: string) => new Date(Date.parse(endAt) - 1).toISOString().slice(0, 10);
  return [
    ...occupations.map((o) => [
      o.environment.code,
      o.title,
      o.startAt.slice(0, 10),
      lastDay(o.endAt),
      o.requesterLabel ?? o.requesterUpn ?? '',
      o.type.label,
      o.description ?? '',
      '',
    ]),
    ...vacations.map((v) => [v.envCode, v.reason, v.startDate, v.endDate, '', 'Vacation', '', '']),
  ].sort((a, b) => `${a[2] ?? ''}${a[0] ?? ''}`.localeCompare(`${b[2] ?? ''}${b[0] ?? ''}`));
}

/** The template, or with `rows` the calendar export (same columns, lists and help). */
export async function campaignTemplate(pool: Pool, rows: string[][] = []): Promise<Buffer> {
  const { envs, types } = await loadRefs(pool);
  const envCodes = [...envs.values()].filter((e) => e.isActive).map((e) => e.code);
  const typeLabels = [
    'Utilisation',
    'Intervention',
    ...[...types.values()]
      .filter((t) => t.code !== 'utilisation' && t.code !== 'intervention')
      .map((t) => t.label),
    'Vacation',
  ];
  return templateXlsx(
    CAMPAIGN_SHEET,
    [
      { name: 'Env', required: true, help: 'Environnement (TST = FTPM).', list: envCodes },
      { name: 'Campagne', required: true, help: 'Nom de la campagne, 255 caractères au plus.' },
      { name: 'Début', required: true, help: 'Premier jour (JJ/MM/AAAA).', date: true },
      { name: 'Fin', required: true, help: 'Dernier jour, inclus (JJ/MM/AAAA).', date: true },
      {
        name: 'Interlocuteur',
        required: false,
        help: 'Nom(s) ou e-mail ; obligatoire pour une utilisation.',
      },
      {
        name: 'Type',
        required: true,
        help: 'Utilisation, Intervention (le type suit le début du nom : MAJ, Refresh…) ou un type précis ; Vacation pour une vacation.',
        list: typeLabels,
      },
      { name: 'Utilisation', required: false, help: 'Ce qui est testé, besoins particuliers.' },
      { name: 'Commentaire', required: false, help: 'Remarque libre.' },
    ],
    {
      rows,
      importHelp:
        'Remplir une ligne par campagne, puis importer ce fichier tel quel (.xlsx) depuis le Calendrier, ou l’enregistrer en « CSV UTF-8 ». L’onglet « Occupation des env » de l’Excel de contexte s’importe aussi directement. Avant d’écrire quoi que ce soit, l’import liste les doublons, les campagnes déjà présentes à d’autres dates et les dépassements de capacité : c’est toi qui choisis.',
    },
  );
}
