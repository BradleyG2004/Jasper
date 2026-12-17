/**
 * Reads one sheet of an .xlsx as rows of text: shared and inline strings as written,
 * numbers (dates included: Excel serial days) as their stored value. Zip and XML by hand,
 * like template.ts: no spreadsheet dependency for one table.
 */
import { inflateRawSync } from 'node:zlib';
import { HttpError } from '../http/errors.js';

const unreadable = () =>
  new HttpError(400, 'XLSX_UNREADABLE', 'Fichier Excel illisible : enregistre-le en .xlsx.');

/** Inflated size cap of one entry: a few MB of sheet, never a zip bomb. */
const MAX_ENTRY_BYTES = 20 * 2 ** 20;

/** Entries of a zip, by name, from its central directory; a damaged zip is a 400. */
function unzip(bytes: Buffer): Map<string, Buffer> {
  try {
    return entries(bytes);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw unreadable();
  }
}

function entries(bytes: Buffer): Map<string, Buffer> {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw unreadable();
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw unreadable();
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const skip = bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw unreadable();
    files.set(
      name,
      method === 8 ? inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES }) : data,
    );
    at += 46 + nameLength + skip;
  }
  return files;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name: string) =>
    name.startsWith('#')
      ? String.fromCodePoint(
          name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10),
        )
      : (ENTITIES[name] ?? whole),
  );

/** Text of every <t> in `xml`, run by run (rich text is several runs). */
const texts = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decode(m[1] ?? '')).join('');

/** Column letters of a cell reference → 0-based index (A → 0, AA → 26). */
function columnIndex(ref: string): number {
  let n = 0;
  for (const letter of /^[A-Z]+/.exec(ref)?.[0] ?? '') n = n * 26 + letter.charCodeAt(0) - 64;
  return n - 1;
}

/** The sheet called `name` (case and spaces ignored), else the first one. */
export function readSheet(bytes: Buffer, name?: string): string[][] {
  const files = unzip(bytes);
  const read = (entry: string) => files.get(entry)?.toString('utf8');
  const sheets = [...(read('xl/workbook.xml') ?? '').matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]);
  const wanted = name?.trim().toLowerCase();
  const tag =
    sheets.find(
      (t) =>
        decode(/\bname="([^"]*)"/.exec(t)?.[1] ?? '')
          .trim()
          .toLowerCase() === wanted,
    ) ?? sheets[0];
  const relId = /\br:id="([^"]+)"/.exec(tag ?? '')?.[1];
  const rels = read('xl/_rels/workbook.xml.rels') ?? '';
  const target = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => m[0])
    .find((tag) => tag.includes(`Id="${relId ?? ''}"`))
    ?.match(/Target="([^"]+)"/)?.[1];
  const sheet = target && read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw unreadable();
  const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => texts(m[1] ?? ''),
  );
  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: string[] = [];
    for (const c of (row[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? '';
      const body = c[2] ?? '';
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const value = /<v>([^<]*)<\/v>/.exec(body)?.[1];
      const text =
        type === 's'
          ? (shared[Number(value)] ?? '')
          : type === 'inlineStr'
            ? texts(body)
            : decode(value ?? '');
      cells[columnIndex(/\br="([A-Z]+)/.exec(attrs)?.[1] ?? 'A')] = text;
    }
    // Skipped cells and rows are holes: they become empty.
    rows[Number(row[1]) - 1] = Array.from(cells, (cell: string | undefined) => cell ?? '');
  }
  return Array.from(rows, (row: string[] | undefined) => row ?? []);
}
