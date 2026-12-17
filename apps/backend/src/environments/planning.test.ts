import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { EnvRelease, User } from '@eenv/shared';
import { tableRows as planningRows } from '../csv/review.js';
import { templateXlsx } from '../csv/template.js';
import { outOfOrder, parsePlanning, type PlannedRelease, reviewPlanning } from './planning.js';

const ENVS = new Set(['FTPM', 'CTPM', 'PROD']);

void describe('parsePlanning', () => {
  void it('reads the Param table: header after a title, TST alias, duplicates kept', () => {
    const { releases, failedRows } = parsePlanning(
      [
        ['Planning des versions'],
        [],
        ['Version P@', 'TST', 'CTPM', 'MIG7'],
        ['4.38', '30/10/2023', '', ''],
        ['4.39', '45525', '2024-07-01', ''],
        ['4.38', '08/04/2024', '', ''],
      ],
      ENVS,
    );
    assert.deepEqual(failedRows, []);
    assert.deepEqual(releases, [
      { envCode: 'FTPM', releaseLabel: '4.38', installedOn: '2023-10-30', rowNumber: 4 },
      { envCode: 'FTPM', releaseLabel: '4.39', installedOn: '2024-08-21', rowNumber: 5 },
      { envCode: 'CTPM', releaseLabel: '4.39', installedOn: '2024-07-01', rowNumber: 5 },
      { envCode: 'FTPM', releaseLabel: '4.38', installedOn: '2024-04-08', rowNumber: 6 },
    ]);
  });

  void it('reports every bad cell with its Excel row number', () => {
    const { failedRows } = parsePlanning(
      [
        ['Version P@', 'FTPM', 'MIG7', 'PROD'],
        ['4.40', '31/02/2025', '10/02/2025', '2025-02-01'],
        ['', '01/03/2025', '', ''],
        ['4.41 (été)', '', '', '2025-06-01'],
      ],
      ENVS,
    );
    assert.deepEqual(failedRows, [
      {
        rowNumber: 2,
        errors: [
          'FTPM : date illisible « 31/02/2025 »',
          'colonne « MIG7 » : environnement inconnu',
        ],
      },
      { rowNumber: 3, errors: ['FTPM : Version requise'] },
      { rowNumber: 4, errors: ['PROD : Lettres, chiffres, espace, point, - ou _'] },
    ]);
  });
});

void describe('planningRows', () => {
  void it('reads back the template it writes (.xlsx, dates as Excel days)', () => {
    const file = templateXlsx(
      'Planning',
      [
        { name: 'Version P@', required: true, help: '' },
        { name: 'FTPM', required: false, date: true, help: '' },
        { name: 'PROD', required: false, date: true, help: '' },
      ],
      { rows: [['LIC 4.46.1', '', '2027-01-28']] },
    );
    const rows = planningRows(file);
    assert.deepEqual(rows, [
      ['Version P@', 'FTPM', 'PROD'],
      ['LIC 4.46.1', '', '46415'],
    ]);
    assert.deepEqual(parsePlanning(rows, ENVS).releases, [
      { envCode: 'PROD', releaseLabel: 'LIC 4.46.1', installedOn: '2027-01-28', rowNumber: 2 },
    ]);
  });

  void it('reads a workbook saved by Excel (compressed, shared strings, title line)', () => {
    const file = readFileSync(new URL('fixtures/planning-excel.xlsx', import.meta.url));
    assert.deepEqual(parsePlanning(planningRows(file), ENVS), {
      releases: [
        { envCode: 'FTPM', releaseLabel: '4.40', installedOn: '2025-01-06', rowNumber: 3 },
        { envCode: 'PROD', releaseLabel: 'LIC 4.40.1', installedOn: '2027-01-28', rowNumber: 4 },
      ],
      failedRows: [],
    });
  });

  void it('turns a damaged .xlsx into a 400, not a crash', () => {
    const file = readFileSync(new URL('fixtures/planning-excel.xlsx', import.meta.url));
    assert.throws(() => planningRows(file.subarray(0, file.length - 30)), { status: 400 });
    const scrambled = Buffer.from(file);
    scrambled.fill(0x41, 60, 400); // inside the first compressed entry
    assert.throws(() => planningRows(scrambled), { status: 400 });
  });

  void it('reads a CSV UTF-8 of a French Excel', () => {
    const csv = Buffer.from('\uFEFFVersion P@;FTPM;PROD\r\n4.45;03/11/2026;15/10/2026\r\n');
    assert.deepEqual(parsePlanning(planningRows(csv), ENVS).releases, [
      { envCode: 'FTPM', releaseLabel: '4.45', installedOn: '2026-11-03', rowNumber: 2 },
      { envCode: 'PROD', releaseLabel: '4.45', installedOn: '2026-10-15', rowNumber: 2 },
    ]);
  });
});

const ACTOR = { id: 'u1', email: 'valideur@example.test' } as User;
const ENV_IDS = new Map([
  ['FTPM', 'e1'],
  ['PROD', 'e2'],
]);
const inBase = (envCode: string, releaseLabel: string, installedOn: string): EnvRelease => ({
  id: `${envCode}-${releaseLabel}`,
  envCode,
  releaseLabel,
  installedOn,
});
const inFile = (
  envCode: string,
  releaseLabel: string,
  installedOn: string,
  rowNumber: number,
): PlannedRelease => ({ envCode, releaseLabel, installedOn, rowNumber });
const view = (items: ReturnType<typeof reviewPlanning>) =>
  items.map(({ key, status, issues, choices }) => ({
    key,
    status,
    issues,
    choices: choices.map((c) => c.value),
  }));

void describe('reviewPlanning', () => {
  void it('sorts lines into new, same and date conflicts', () => {
    const items = reviewPlanning(
      ACTOR,
      ENV_IDS,
      [
        inFile('FTPM', '4.44', '2026-06-23', 2),
        inFile('FTPM', '4.45', '2026-11-03', 3),
        inFile('FTPM', '4.46', '2027-02-01', 4),
      ],
      [inBase('FTPM', '4.44', '2026-06-23'), inBase('FTPM', '4.45', '2026-10-20')],
    );
    assert.deepEqual(view(items), [
      { key: 'FTPM|4.44', status: 'same', issues: [], choices: [] },
      {
        key: 'FTPM|4.45',
        status: 'conflict',
        issues: ['Date différente : 20/10/2026 en base, 03/11/2026 dans le fichier'],
        choices: ['file', 'skip'],
      },
      { key: 'FTPM|4.46', status: 'new', issues: [], choices: [] },
    ]);
    assert.deepEqual(Object.keys(items[1]?.writes ?? {}), ['file']);
  });

  void it('makes the user pick one date of a release listed twice', () => {
    const [item] = reviewPlanning(
      ACTOR,
      ENV_IDS,
      [inFile('FTPM', '4.38', '2023-10-30', 14), inFile('FTPM', '4.38', '2024-04-08', 18)],
      [inBase('FTPM', '4.38', '2024-04-08')],
    );
    assert.equal(item?.status, 'conflict');
    assert.deepEqual(item.issues, [
      'En double dans le fichier : 30/10/2023 (ligne 14), 08/04/2024 (ligne 18)',
      'En base : 08/04/2024',
    ]);
    assert.deepEqual(
      item.choices.map((c) => c.value),
      ['2023-10-30', 'skip'],
    );
    // The file date equal to the stored one is « Garder la date en base », not a second choice.
    assert.equal(item.choices[1]?.label, 'Garder la date en base (08/04/2024)');
    assert.deepEqual(Object.keys(item.writes), ['2023-10-30']);
  });

  void it("flags versions installed out of order (the Excel's PROD 4.46)", () => {
    const items = reviewPlanning(
      ACTOR,
      ENV_IDS,
      [inFile('PROD', '4.46', '2026-01-28', 20)],
      [inBase('PROD', '4.43', '2026-01-29'), inBase('PROD', '4.45', '2026-10-15')],
    );
    assert.deepEqual(view(items), [
      {
        key: 'PROD|4.46',
        status: 'conflict',
        issues: ['Ordre incohérent sur PROD : 4.46 le 28/01/2026, avant 4.45 le 15/10/2026'],
        choices: ['add', 'skip'],
      },
    ]);
  });

  void it('compares versions as numbers, not text', () => {
    const dates = new Map([
      ['4.9', '2024-01-01'],
      ['4.10', '2024-06-01'],
      ['LIC 4.10.1', '2020-01-01'],
    ]);
    assert.deepEqual(outOfOrder(dates), []);
    dates.set('4.10', '2023-06-01');
    assert.deepEqual(outOfOrder(dates), [{ earlier: '4.9', later: '4.10' }]);
  });
});
