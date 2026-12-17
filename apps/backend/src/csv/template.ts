/**
 * Import templates: an .xlsx whose first sheet has the CSV columns, drop-down lists fed by
 * the live catalogue and date checks. Filled in Excel, then « Enregistrer sous → CSV UTF-8 »,
 * it imports as is (Excel writes dates as JJ/MM/AAAA, which the import reads).
 * Written by hand (stored zip, inline strings): no spreadsheet dependency for two files.
 */
import { crc32 } from 'node:zlib';

/** One column of the entry sheet. */
export interface TemplateColumn {
  name: string;
  required: boolean;
  help: string;
  /** Allowed values: a drop-down list, kept on the « Listes » sheet. */
  list?: readonly string[];
  date?: boolean;
  /** Value of the example row. */
  example?: string;
}

const ROWS = 500; // checked rows under the header
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A, B… Z, AA… */
function columnLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** `YYYY-MM-DD` → Excel serial day. */
const serial = (day: string) => (Date.parse(`${day}T00:00:00Z`) - EXCEL_EPOCH) / DAY_MS;

function cell(ref: string, value: string, style = 0): string {
  const s = style === 0 ? '' : ` s="${String(style)}"`;
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheet(rows: string[][], options: { cols?: string; extra?: string; header?: boolean }) {
  const body = rows
    .map((cells, r) => {
      const xml = cells
        .map((value, c) => {
          const ref = `${columnLetter(c)}${String(r + 1)}`;
          if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return `<c r="${ref}" s="2"><v>${String(serial(value))}</v></c>`;
          }
          return value === '' ? '' : cell(ref, value, options.header && r === 0 ? 1 : 0);
        })
        .join('');
      return `<row r="${String(r + 1)}">${xml}</row>`;
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (options.header
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : '') +
    (options.cols ?? '') +
    `<sheetData>${body}</sheetData>` +
    (options.extra ?? '') +
    '</worksheet>'
  );
}

function entrySheet(
  columns: readonly TemplateColumn[],
  listRefs: Map<string, string>,
  rows: readonly string[][],
): string {
  const cols =
    '<cols>' +
    columns
      .map((c, i) => {
        const n = String(i + 1);
        // New rows keep the column style: dates stay dates, and text stays text (Excel would
        // turn a typed 4.40 into the number 4.4).
        return `<col min="${n}" max="${n}" width="${c.date ? 14 : 24}" customWidth="1" style="${c.date ? '2' : '3'}"/>`;
      })
      .join('') +
    '</cols>';
  const validations = columns.flatMap((c, i) => {
    const range = `${columnLetter(i)}2:${columnLetter(i)}${String(ROWS + 1)}`;
    const prompt = `promptTitle="${escapeXml(c.name)}" prompt="${escapeXml(c.help.slice(0, 250))}" showInputMessage="1"`;
    const ref = listRefs.get(c.name);
    if (ref !== undefined) {
      return [
        `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Valeur hors liste" error="Choisir une valeur de la liste." ${prompt} sqref="${range}"><formula1>${ref}</formula1></dataValidation>`,
      ];
    }
    if (c.date === true) {
      return [
        `<dataValidation type="date" operator="between" allowBlank="1" showErrorMessage="1" errorTitle="Date attendue" error="Saisir une date (JJ/MM/AAAA)." ${prompt} sqref="${range}"><formula1>${String(serial('2020-01-01'))}</formula1><formula2>${String(serial('2050-12-31'))}</formula2></dataValidation>`,
      ];
    }
    return [`<dataValidation allowBlank="1" ${prompt} sqref="${range}"/>`];
  });
  return sheet([columns.map((c) => c.name), ...rows], {
    header: true,
    cols,
    extra: `<dataValidations count="${String(validations.length)}">${validations.join('')}</dataValidations>`,
  });
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border/></borders>' +
  '<cellStyleXfs count="1"><xf/></cellStyleXfs>' +
  '<cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="49" applyNumberFormat="1"/></cellXfs>' +
  '</styleSheet>';

/** Stored (uncompressed) zip: enough for a few kilobytes of XML. */
function zip(files: [name: string, content: string][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, 'utf8');
    const fileName = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fileName, data);
    centrals.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

/**
 * The workbook: entry sheet (saved as CSV), « Listes » (drop-down values) when a column has
 * one, « Aide ». `rows` replaces the example row; `importHelp`, the default import advice.
 */
export function templateXlsx(
  sheetName: string,
  columns: readonly TemplateColumn[],
  options: { rows?: string[][]; importHelp?: string } = {},
): Buffer {
  const listed = columns.filter((c) => c.list !== undefined);
  const listRefs = new Map(
    listed.map((c, i) => {
      const letter = columnLetter(i);
      const last = Math.max(2, (c.list?.length ?? 0) + 1);
      return [c.name, `Listes!$${letter}$2:$${letter}$${String(last)}`];
    }),
  );
  const listRows: string[][] = [listed.map((c) => c.name)];
  const longest = Math.max(0, ...listed.map((c) => c.list?.length ?? 0));
  for (let r = 0; r < longest; r++) listRows.push(listed.map((c) => c.list?.[r] ?? ''));
  const help: string[][] = [
    ['Colonne', 'Obligatoire', 'Contenu'],
    ...columns.map((c) => [c.name, c.required ? 'oui' : 'non', c.help]),
    ['', '', ''],
    [
      'Import',
      '',
      options.importHelp ??
        `Remplir la feuille « ${sheetName} » (une ligne par élément, la ligne 2 est un exemple à remplacer), puis Fichier → Enregistrer sous → « CSV UTF-8 (délimité par des points-virgules) » et importer ce fichier. Les listes déroulantes reprennent le catalogue du jour du téléchargement.`,
    ],
  ];
  const sheets: [string, string][] = [
    [
      sheetName,
      entrySheet(columns, listRefs, options.rows ?? [columns.map((c) => c.example ?? '')]),
    ],
    ...(listed.length > 0
      ? [['Listes', sheet(listRows, { header: true })] as [string, string]]
      : []),
    [
      'Aide',
      sheet(help, {
        header: true,
        cols: '<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="12" customWidth="1"/><col min="3" max="3" width="100" customWidth="1"/></cols>',
      }),
    ],
  ];
  const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    [
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        `<Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/>` +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${String(i + 1)}.xml" ContentType="${ct}.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      'xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets
          .map(
            ([name], i) =>
              `<sheet name="${escapeXml(name)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 1)}"/>`,
          )
          .join('') +
        '</sheets></workbook>',
    ],
    [
      'xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${String(i + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${String(sheets.length + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ],
    ['xl/styles.xml', STYLES],
    ...sheets.map(([, xml], i): [string, string] => [
      `xl/worksheets/sheet${String(i + 1)}.xml`,
      xml,
    ]),
  ]);
}

/** Catalogue values offered by the drop-down lists. */
export interface TemplateLists {
  environments: readonly string[];
  bookableEnvironments: readonly string[];
  types: readonly string[];
  applications: readonly string[];
  teams: readonly string[];
  testTypes: readonly string[];
}

/** Columns in the order of OCCUPATION_COLUMNS. */
export function occupationTemplate(lists: TemplateLists): Buffer {
  return templateXlsx('Occupations', [
    {
      name: 'environment_code',
      required: true,
      help: 'Code de l’environnement.',
      list: lists.environments,
      example: lists.environments[0] ?? '',
    },
    {
      name: 'type_code',
      required: true,
      help: 'Code du type : utilisation ou une intervention (update = MAJ, version_upgrade = montée de version…).',
      list: lists.types,
      example: 'utilisation',
    },
    {
      name: 'start_at',
      required: true,
      help: 'Premier jour (JJ/MM/AAAA).',
      date: true,
      example: '2027-01-04',
    },
    {
      name: 'end_at',
      required: true,
      help: 'Dernier jour, inclus (JJ/MM/AAAA).',
      date: true,
      example: '2027-01-08',
    },
    {
      name: 'title',
      required: true,
      help: 'Nom de la campagne (255 caractères max).',
      example: 'Recette v-janv27',
    },
    { name: 'description', required: false, help: 'Texte libre (5 000 caractères max).' },
    {
      name: 'author_email',
      required: true,
      help: 'E-mail de la personne qui saisit.',
      example: 'prenom.nom@malakoffhumanis.com',
    },
    {
      name: 'requester_email',
      required: false,
      help: 'E-mail de l’interlocuteur ; obligatoire pour une utilisation.',
      example: 'prenom.nom@malakoffhumanis.com',
    },
    {
      name: 'application_code',
      required: false,
      help: 'Application concernée, si une seule.',
      list: lists.applications,
    },
    {
      name: 'status',
      required: false,
      help: 'active (défaut) ou cancelled.',
      list: ['active', 'cancelled'],
    },
  ]);
}

/** Columns in the order of RESERVATION_COLUMNS. */
export function reservationTemplate(lists: TemplateLists): Buffer {
  return templateXlsx('Demandes', [
    {
      name: 'demandeur_email',
      required: true,
      help: 'E-mail d’un compte existant.',
      example: 'prenom.nom@malakoffhumanis.com',
    },
    { name: 'project_name', required: false, help: 'Nom de campagne ; à défaut, le type de test.' },
    {
      name: 'team_name',
      required: true,
      help: 'Équipe, de la liste.',
      list: lists.teams,
      example: lists.teams[0] ?? '',
    },
    {
      name: 'test_type',
      required: true,
      help: 'Type de test, de la liste.',
      list: lists.testTypes,
      example: lists.testTypes[0] ?? '',
    },
    {
      name: 'needs_performance',
      required: false,
      help: 'Besoin de performances : oui ou non (défaut).',
      list: ['oui', 'non'],
      example: 'non',
    },
    {
      name: 'environment_code',
      required: true,
      help: 'Environnement demandé (jamais PROD).',
      list: lists.bookableEnvironments,
      example: lists.bookableEnvironments[0] ?? '',
    },
    {
      name: 'start_at',
      required: true,
      help: 'Premier jour (JJ/MM/AAAA).',
      date: true,
      example: '2027-01-04',
    },
    {
      name: 'end_at',
      required: true,
      help: 'Dernier jour, inclus (JJ/MM/AAAA).',
      date: true,
      example: '2027-01-08',
    },
    {
      name: 'mep_date',
      required: false,
      help: 'Date de mise en production, si connue (JJ/MM/AAAA).',
      date: true,
    },
    {
      name: 'apps_versions_free_text',
      required: false,
      help: 'Applications et versions, en texte libre (500 caractères max).',
    },
    { name: 'note', required: false, help: 'Commentaire (2 000 caractères max).' },
    { name: 'status', required: false, help: 'pending seulement (défaut).', list: ['pending'] },
  ]);
}
