/**
 * Reviewed imports. A plan is computed from the file and the current data, writing nothing:
 * every line is new, already there, or a conflict (date mismatch, duplicate, overlap…) with
 * the options the user can choose. Step 1 returns it as the analysis; step 2 computes it again
 * (the data may have moved meanwhile) and runs the chosen writes in one transaction.
 */
import type { Request, Response } from 'express';
import type { Pool, PoolConnection } from 'mysql2/promise';
import Papa from 'papaparse';
import { z } from 'zod';
import type {
  ImportAnalysis,
  ImportChoice,
  ImportDecisions,
  ImportFailedRow,
  ImportItem,
  ImportOutcome,
} from '@eenv/shared';
import { withTransaction } from '../db/transaction.js';
import { HttpError } from '../http/errors.js';
import { DELIMITER, decodeUtf8 } from './parse.js';
import { isoFromFrench } from './schemas.js';
import { readSheet } from './xlsx.js';

export const SKIP = 'skip';
/** The write of a `new` item. */
export const ADD = 'add';

/** A write the user can choose; it says what it did. */
export type Write = (conn: PoolConnection) => Promise<'added' | 'updated'>;

export interface PlannedItem extends ImportItem {
  /** By choice value: `add` for a new item, the non-skip choices of a conflict. */
  writes: Record<string, Write>;
}

export interface ImportPlan {
  items: PlannedItem[];
  failedRows: ImportFailedRow[];
}

export const skipChoice = (label = 'Ignorer cette ligne'): ImportChoice => ({ value: SKIP, label });

/** Turns a new item into a conflict, keeping its write as « import anyway ». */
export function flag(item: PlannedItem, issue: string): void {
  item.issues.push(issue);
  if (item.status === 'conflict') return;
  item.status = 'conflict';
  item.choices = [{ value: ADD, label: 'Importer quand même' }, skipChoice()];
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** A date cell: Excel serial day (.xlsx), JJ/MM/AAAA (CSV of a French Excel) or AAAA-MM-JJ. */
export function cellDay(cell: string): string {
  if (/^\d+(\.\d+)?$/.test(cell)) {
    return new Date(EXCEL_EPOCH + Math.floor(Number(cell)) * 86_400_000).toISOString().slice(0, 10);
  }
  return isoFromFrench(cell);
}

/** `16/12/2026` for messages. */
export const frDay = (iso: string): string =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** The rows of an uploaded table: .xlsx (zip signature; `sheet` if it has one) or CSV « ; ». */
export function tableRows(bytes: Buffer, sheet?: string): string[][] {
  if (bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return readSheet(bytes, sheet);
  }
  return Papa.parse<string[]>(decodeUtf8(bytes), { delimiter: DELIMITER, skipEmptyLines: true })
    .data;
}

const decisionsSchema = z.record(z.string().max(64), z.string().max(80));

/** The `?decisions=` of step 2 (a JSON object), or undefined for an analysis. */
function decisionsOf(query: Request['query']): ImportDecisions | undefined {
  const raw = query.decisions;
  if (raw === undefined) return undefined;
  try {
    return decisionsSchema.parse(JSON.parse(typeof raw === 'string' ? raw : ''));
  } catch {
    throw new HttpError(400, 'IMPORT_DECISIONS', 'Choix d’import illisibles.');
  }
}

/** Runs the chosen writes, all or nothing; a conflict without a valid choice is a 409. */
export async function applyPlan(
  pool: Pool,
  plan: ImportPlan,
  decisions: ImportDecisions,
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { added: 0, updated: 0, skipped: 0 };
  const chosen: Write[] = [];
  const missing: string[] = [];
  for (const item of plan.items) {
    const decision = decisions[item.key];
    let choice: string;
    if (item.status === 'same') choice = SKIP;
    else if (item.status === 'new') choice = decision === SKIP ? SKIP : ADD;
    else if (decision !== undefined && item.choices.some((c) => c.value === decision)) {
      choice = decision;
    } else {
      missing.push(`ligne ${String(item.rowNumber)} : ${item.label}`);
      continue;
    }
    const write = item.writes[choice];
    if (write) chosen.push(write);
    else outcome.skipped++;
  }
  if (missing.length > 0) {
    throw new HttpError(
      409,
      'IMPORT_DECISIONS',
      'Le fichier ou les données ont changé depuis l’analyse : relance-la et refais tes choix.',
      { missing },
    );
  }
  await withTransaction(pool, async (conn) => {
    for (const write of chosen) outcome[await write(conn)]++;
  });
  return outcome;
}

const analysisOf = ({ items, failedRows }: ImportPlan): ImportAnalysis => ({
  items: items.map(({ writes: _writes, ...item }) => item),
  failedRows,
});

/** Step 1 (no `decisions`): the analysis. Step 2: the outcome of the user's choices. */
export async function reviewImport(
  req: Request,
  res: Response,
  pool: Pool,
  plan: () => Promise<ImportPlan>,
): Promise<void> {
  const decisions = decisionsOf(req.query);
  const current = await plan();
  res.json(decisions ? await applyPlan(pool, current, decisions) : analysisOf(current));
}
