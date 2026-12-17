/**
 * P@ release planning, in the shape of the Excel's Param!TAB_versions table: one row per
 * release (« Version P@ » first), one column per environment, the install date in the cell.
 * Valideurs download it filled with today's releases, edit it in Excel and import it back
 * (.xlsx as is, or saved as CSV UTF-8). The import adds new releases and moves changed
 * dates, all or nothing; it never deletes.
 */
import { randomUUID } from 'node:crypto';
import Papa from 'papaparse';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { PlanningImportResult, User } from '@eenv/shared';
import { PROD_ENV_CODE, releaseInputSchema } from '@eenv/shared/reservations';
import { writeAudit } from '../audit.js';
import { DELIMITER, decodeUtf8 } from '../csv/parse.js';
import { isoFromFrench } from '../csv/schemas.js';
import { templateXlsx } from '../csv/template.js';
import { readFirstSheet } from '../csv/xlsx.js';
import { withTransaction } from '../db/transaction.js';
import { listReleases } from '../modules/environments/environments.repository.js';

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
/** The Excel names FTPM « TST » (docs/unification.md). */
const ALIASES: Record<string, string> = { TST: 'FTPM' };

export interface PlannedRelease {
  envCode: string;
  releaseLabel: string;
  installedOn: string;
}

/** A cell date: Excel serial day (.xlsx), JJ/MM/AAAA (CSV of a French Excel) or AAAA-MM-JJ. */
function dayOf(cell: string): string {
  if (/^\d+(\.\d+)?$/.test(cell)) {
    return new Date(EXCEL_EPOCH + Math.floor(Number(cell)) * 86_400_000).toISOString().slice(0, 10);
  }
  return isoFromFrench(cell);
}

/**
 * Releases of a planning table. The header is the first row naming an environment (else the
 * first non-empty one); a column whose header
 * is not a known environment is an error only where it holds dates. A release listed twice
 * for an environment keeps its last date (the Excel's TST 4.38). Rows are numbered as in Excel.
 */
export function parsePlanning(
  rows: readonly (readonly string[])[],
  envCodes: ReadonlySet<string>,
): { releases: PlannedRelease[]; failedRows: PlanningImportResult['failedRows'] } {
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
  const releases = new Map<string, PlannedRelease>();
  const failedRows: PlanningImportResult['failedRows'] = [];
  trimmed.slice(headerAt + 1).forEach((row, i) => {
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
        installedOn: dayOf(cell),
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const what =
          issue?.path[0] === 'installedOn' ? `date illisible « ${cell} »` : issue?.message;
        errors.push(`${envCode} : ${what ?? 'valeur invalide'}`);
        return;
      }
      releases.set(`${envCode} ${parsed.data.releaseLabel}`, { envCode, ...parsed.data });
    });
    if (errors.length > 0) failedRows.push({ rowNumber: headerAt + i + 2, errors });
  });
  return { releases: [...releases.values()], failedRows };
}

/** The rows of an uploaded planning: .xlsx (zip signature) or CSV UTF-8 with « ; ». */
export function planningRows(bytes: Buffer): string[][] {
  if (bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return readFirstSheet(bytes);
  }
  return Papa.parse<string[]>(decodeUtf8(bytes), { delimiter: DELIMITER, skipEmptyLines: true })
    .data;
}

interface EnvRow extends RowDataPacket {
  id: string;
  code: string;
}

export async function importPlanning(
  pool: Pool,
  actor: User,
  bytes: Buffer,
): Promise<PlanningImportResult> {
  const [envs] = await pool.query<EnvRow[]>('SELECT id, code FROM eenv_environments');
  const envIds = new Map(envs.map((e) => [e.code, e.id]));
  const { releases, failedRows } = parsePlanning(planningRows(bytes), new Set(envIds.keys()));
  const result = { added: 0, updated: 0, unchanged: 0, successCount: 0, failedRows };
  if (failedRows.length > 0) return result;

  await withTransaction(pool, async (conn) => {
    const existing = new Map(
      (await listReleases(conn)).map((r) => [`${r.envCode} ${r.releaseLabel}`, r]),
    );
    for (const release of releases) {
      const before = existing.get(`${release.envCode} ${release.releaseLabel}`);
      if (before?.installedOn === release.installedOn) {
        result.unchanged++;
        continue;
      }
      const id = before?.id ?? randomUUID();
      if (before) {
        await conn.execute('UPDATE eenv_env_releases SET installed_on = ? WHERE id = ?', [
          release.installedOn,
          id,
        ]);
        result.updated++;
      } else {
        await conn.execute(
          `INSERT INTO eenv_env_releases (id, environment_id, release_label, installed_on)
           VALUES (?, ?, ?, ?)`,
          [id, envIds.get(release.envCode) ?? null, release.releaseLabel, release.installedOn],
        );
        result.added++;
      }
      await writeAudit(conn, {
        entityType: 'env_release',
        entityId: id,
        action: before ? 'update' : 'create',
        actor: actor.email,
        before: before && { installedOn: before.installedOn },
        after: { ...release, source: 'planning' },
      });
    }
  });
  result.successCount = result.added + result.updated;
  return result;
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
