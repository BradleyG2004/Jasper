/**
 * CSV in the French Excel dialect: UTF-8 (BOM optional on read, always written), `;` separator.
 * docs/csv-formats.md describes the columns.
 */
import Papa from 'papaparse';
import { HttpError } from '../http/errors.js';

export const DELIMITER = ';';
const BOM = '\uFEFF';

/** Strict UTF-8; drops a leading BOM. Excel's plain « CSV » (Windows-1252) is refused. */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(
      400,
      'CSV_ENCODING',
      'Le fichier n’est pas en UTF-8 : dans Excel, « Enregistrer sous » → « CSV UTF-8 (délimité par des points-virgules) ».',
    );
  }
}

export interface CsvRow {
  /** Line in the file as Excel numbers it: the header is line 1. */
  line: number;
  /** Missing cells are absent; extra cells land in `__parsed_extra`. */
  values: Record<string, unknown>;
}

/** Parses `text`, checking that every `required` column is in the header (case-insensitive). */
export function parseCsv(text: string, required: readonly string[]): CsvRow[] {
  const result = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    delimiter: DELIMITER,
    // Blank lines are dropped below, after numbering: skipping them here would shift the numbers.
    skipEmptyLines: false,
    dynamicTyping: false,
    transformHeader: (header) => header.trim().toLowerCase(),
  });
  const header = result.meta.fields ?? [];
  const missing = required.filter((column) => !header.includes(column));
  if (missing.length > 0) {
    const hint = header.length === 1 ? ' Le séparateur attendu est « ; ».' : '';
    throw new HttpError(400, 'CSV_HEADER', `Colonnes manquantes : ${missing.join(', ')}.${hint}`, {
      missing,
      found: header,
    });
  }
  // Papaparse keeps no line numbers: a row starts one line after the previous one, plus the
  // line breaks inside its quoted cells (multi-line descriptions).
  let line = 2;
  return result.data
    .map((values) => {
      const row = { line, values };
      line += 1 + (Object.values(values).flat().join('').match(/\n/g)?.length ?? 0);
      return row;
    })
    .filter(({ values }) =>
      Object.values(values).some((value) => typeof value === 'string' && value.trim() !== ''),
    );
}

/** `rows` as CSV text, BOM included. Cells starting with = + - @ are escaped (no formulas). */
export function toCsv(columns: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const cells = rows.map((row) => row.map((cell) => cell ?? ''));
  return (
    BOM +
    Papa.unparse(
      { fields: [...columns], data: cells },
      { delimiter: DELIMITER, newline: '\r\n', escapeFormulae: true },
    )
  );
}
