/**
 * P@ release planning, in the shape of the Excel's Param!TAB_versions table: one row per
 * release (« Version P@ » first), one column per environment, the install date in the cell.
 * Valideurs download it filled with today's releases, edit it in Excel and import it back
 * (.xlsx as is, or saved as CSV UTF-8), after reviewing what differs from the base: a date
 * that moves, a release listed twice, versions installed out of order. It never deletes.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { EnvRelease, ImportFailedRow, User } from '@eenv/shared';
import { PROD_ENV_CODE, releaseInputSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import {
  ADD,
  cellDay,
  flag,
  frDay,
  type ImportPlan,
  type PlannedItem,
  skipChoice,
  tableRows,
  type Write,
} from '../csv/review.js';
import { templateXlsx } from '../csv/template.js';
import { listReleases } from '../modules/environments/environments.repository.js';

/** The Excel names FTPM « TST » (docs/unification.md). */
const ALIASES: Record<string, string> = { TST: 'FTPM' };

export interface PlannedRelease {
  envCode: string;
  releaseLabel: string;
  installedOn: string;
  rowNumber: number;
}

/**
 * Every dated cell of a planning table, duplicates included. The header is the first row naming
 * an environment (else the first non-empty one); a column whose header is not a known
 * environment is an error only where it holds dates. Rows are numbered as in Excel.
 */
export function parsePlanning(
  rows: readonly (readonly string[])[],
  envCodes: ReadonlySet<string>,
): { releases: PlannedRelease[]; failedRows: ImportFailedRow[] } {
  const trimmed = rows.map((row) => row.map((cell) => cell.trim()));
  const codesOf = (row: readonly string[]) =>
    row.map((cell) => {
      const code = cell.toUpperCase();
      return ALIASES[code] ?? code;
    });
  // The header is the first row naming an environment: a title line above it is skipped.
  const found = trimmed.findIndex((row) => codesOf(row).some((code) => envCodes.has(code)));
  const headerAt = found < 0 ? trimmed.findIndex((row) => row.some((cell) => cell !== '')) : found;
  const header = codesOf(trimmed[headerAt] ?? []);
  const releases: PlannedRelease[] = [];
  const failedRows: ImportFailedRow[] = [];
  trimmed.slice(headerAt + 1).forEach((row, i) => {
    const rowNumber = headerAt + i + 2;
    const errors: string[] = [];
    const label = row[0] ?? '';
    row.slice(1).forEach((cell, c) => {
      if (cell === '') return;
      const envCode = header[c + 1] ?? '';
      if (!envCodes.has(envCode)) {
        errors.push(`colonne « ${envCode} » : environnement inconnu`);
        return;
      }
      const parsed = releaseInputSchema.safeParse({
        releaseLabel: label,
        installedOn: cellDay(cell),
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const what =
          issue?.path[0] === 'installedOn' ? `date illisible « ${cell} »` : issue?.message;
        errors.push(`${envCode} : ${what ?? 'valeur invalide'}`);
        return;
      }
      releases.push({ envCode, ...parsed.data, rowNumber });
    });
    if (errors.length > 0) failedRows.push({ rowNumber, errors });
  });
  return { releases, failedRows };
}

/** `4.46` → [4, 46]; null for labels that are not a plain version (`LIC 4.37.1`). */
const versionOf = (label: string): number[] | null =>
  /^\d+(\.\d+)+$/.test(label) ? label.split('.').map(Number) : null;

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Pairs of versions installed out of order on one environment once `planned` replaces the
 * current dates: a later version dated before an earlier one (the Excel's PROD 4.46).
 */
export function outOfOrder(
  dates: ReadonlyMap<string, string>,
): { earlier: string; later: string }[] {
  const versions = [...dates]
    .map(([label, day]) => ({ label, day, version: versionOf(label) }))
    .filter((v): v is { label: string; day: string; version: number[] } => v.version !== null)
    .sort((a, b) => compareVersions(a.version, b.version));
  return versions.flatMap((v, i) => {
    const previous = versions[i - 1];
    return previous && v.day < previous.day ? [{ earlier: previous.label, later: v.label }] : [];
  });
}

interface EnvRow extends RowDataPacket {
  id: string;
  code: string;
}

/** The review of an uploaded planning against the releases in base. */
export async function planPlanning(pool: Pool, actor: User, bytes: Buffer): Promise<ImportPlan> {
  const [envs] = await pool.query<EnvRow[]>('SELECT id, code FROM eenv_environments');
  const envIds = new Map(envs.map((e) => [e.code, e.id]));
  const { releases, failedRows } = parsePlanning(tableRows(bytes), new Set(envIds.keys()));
  return { items: reviewPlanning(actor, envIds, releases, await listReleases(pool)), failedRows };
}

/** The items of the review; pure, the writes run only when chosen. */
export function reviewPlanning(
  actor: User,
  envIds: ReadonlyMap<string, string>,
  releases: readonly PlannedRelease[],
  current: readonly EnvRelease[],
): PlannedItem[] {
  const existing = new Map(current.map((r) => [keyOf(r), r]));

  const groups = new Map<string, PlannedRelease[]>();
  for (const r of releases) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);

  const write =
    (release: PlannedRelease, before: EnvRelease | undefined): Write =>
    async (conn) =>
      saveRelease(conn, actor, envIds, release, before);

  const items: PlannedItem[] = [];
  const byKey = new Map<string, PlannedItem>();
  for (const [key, cells] of groups) {
    const [first] = cells;
    if (!first) continue;
    const before = existing.get(key);
    const days = [...new Set(cells.map((c) => c.installedOn))];
    const item: PlannedItem = {
      key: `${first.envCode}|${first.releaseLabel}`,
      rowNumber: first.rowNumber,
      label: `${first.envCode} · ${first.releaseLabel} · ${days.map(frDay).join(' ou ')}`,
      status: 'new',
      issues: [],
      choices: [],
      writes: {},
    };
    if (days.length > 1) {
      // Listed twice with different dates: the user keeps one.
      item.status = 'conflict';
      item.issues.push(
        `En double dans le fichier : ${cells.map((c) => `${frDay(c.installedOn)} (ligne ${String(c.rowNumber)})`).join(', ')}`,
      );
      if (before) item.issues.push(`En base : ${frDay(before.installedOn)}`);
      // The file date equal to the stored one is the « keep » choice below.
      for (const day of days.filter((d) => d !== before?.installedOn)) {
        const cell = cells.find((c) => c.installedOn === day) ?? first;
        item.choices.push({ value: day, label: `Garder le ${frDay(day)}` });
        item.writes[day] = write(cell, before);
      }
      item.choices.push(
        skipChoice(before ? `Garder la date en base (${frDay(before.installedOn)})` : 'Ignorer'),
      );
    } else if (before?.installedOn === first.installedOn) {
      item.status = 'same';
      if (cells.length > 1) item.issues.push('En double dans le fichier, même date');
    } else if (before) {
      item.status = 'conflict';
      item.issues.push(
        `Date différente : ${frDay(before.installedOn)} en base, ${frDay(first.installedOn)} dans le fichier`,
      );
      item.choices = [
        { value: 'file', label: `Prendre le ${frDay(first.installedOn)} (fichier)` },
        skipChoice(`Garder le ${frDay(before.installedOn)} (base)`),
      ];
      item.writes.file = write(first, before);
    } else {
      item.writes[ADD] = write(first, undefined);
    }
    items.push(item);
    byKey.set(key, item);
  }

  // Versions out of order once the file's dates are taken (duplicates left aside).
  const planned = new Map<string, Map<string, string>>();
  for (const r of existing.values()) setDay(planned, r.envCode, r.releaseLabel, r.installedOn);
  for (const [key, cells] of groups) {
    const days = new Set(cells.map((c) => c.installedOn));
    const [first] = cells;
    if (first && days.size === 1 && byKey.get(key)?.status !== 'same') {
      setDay(planned, first.envCode, first.releaseLabel, first.installedOn);
    }
  }
  for (const [envCode, dates] of planned) {
    for (const { earlier, later } of outOfOrder(dates)) {
      const message = `Ordre incohérent sur ${envCode} : ${later} le ${frDay(dates.get(later) ?? '')}, avant ${earlier} le ${frDay(dates.get(earlier) ?? '')}`;
      for (const label of [earlier, later]) {
        const item = byKey.get(`${envCode} ${label}`);
        if (item && item.status !== 'same') flag(item, message);
      }
    }
  }
  return items;
}

const keyOf = (r: { envCode: string; releaseLabel: string }) => `${r.envCode} ${r.releaseLabel}`;

function setDay(map: Map<string, Map<string, string>>, env: string, label: string, day: string) {
  const dates = map.get(env) ?? new Map<string, string>();
  dates.set(label, day);
  map.set(env, dates);
}

async function saveRelease(
  conn: PoolConnection,
  actor: User,
  envIds: ReadonlyMap<string, string>,
  release: PlannedRelease,
  before: EnvRelease | undefined,
): Promise<'added' | 'updated'> {
  const id = before?.id ?? randomUUID();
  if (before) {
    await conn.execute('UPDATE eenv_env_releases SET installed_on = ? WHERE id = ?', [
      release.installedOn,
      id,
    ]);
  } else {
    await conn.execute(
      `INSERT INTO eenv_env_releases (id, environment_id, release_label, installed_on)
       VALUES (?, ?, ?, ?)`,
      [id, envIds.get(release.envCode) ?? null, release.releaseLabel, release.installedOn],
    );
  }
  await writeAudit(conn, {
    entityType: 'env_release',
    entityId: id,
    action: before ? 'update' : 'create',
    actor: actor.email,
    before: before && { installedOn: before.installedOn },
    after: {
      envCode: release.envCode,
      releaseLabel: release.releaseLabel,
      installedOn: release.installedOn,
      source: 'planning',
    },
  });
  return before ? 'updated' : 'added';
}

/** Today's planning as the template: active environments, PROD last, releases by date. */
export async function planningTemplate(pool: Pool): Promise<Buffer> {
  const [envs] = await pool.query<EnvRow[]>(
    'SELECT id, code FROM eenv_environments WHERE is_active = 1 ORDER BY sort_order, code',
  );
  const codes = envs
    .map((e) => e.code)
    .sort((a, b) => Number(a === PROD_ENV_CODE) - Number(b === PROD_ENV_CODE));
  const dates = new Map<string, Map<string, string>>(); // label → env → day, by first date
  for (const r of await listReleases(pool)) {
    const byEnv = dates.get(r.releaseLabel) ?? new Map<string, string>();
    byEnv.set(r.envCode, r.installedOn);
    dates.set(r.releaseLabel, byEnv);
  }
  return templateXlsx(
    'Planning',
    [
      {
        name: 'Version P@',
        required: true,
        help: 'Version installée : 4.46, LIC 4.37.1… Une ligne par version.',
      },
      ...codes.map((code) => ({
        name: code,
        required: false,
        date: true,
        help: `Date d’installation de la version sur ${code} (JJ/MM/AAAA). Vide : pas d’installation prévue.`,
      })),
    ],
    {
      rows: [...dates]
        .map(([label, byEnv]) => [label, ...codes.map((c) => byEnv.get(c) ?? '')])
        .filter((row) => row.slice(1).some((day) => day !== '')), // inactive envs only
      importHelp:
        'Ajouter ou corriger des lignes, puis importer ce fichier tel quel (.xlsx) depuis la page Environnements, ou l’enregistrer en « CSV UTF-8 ». Une version déjà connue prend la date du fichier ; une cellule vide ne supprime rien.',
    },
  );
}
