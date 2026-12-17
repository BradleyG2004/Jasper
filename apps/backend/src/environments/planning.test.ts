import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { templateXlsx } from '../csv/template.js';
import { parsePlanning, planningRows } from './planning.js';

const ENVS = new Set(['FTPM', 'CTPM', 'PROD']);

void describe('parsePlanning', () => {
  void it('reads the Param table: header after a title, TST alias, last duplicate wins', () => {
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
      { envCode: 'FTPM', releaseLabel: '4.38', installedOn: '2024-04-08' },
      { envCode: 'FTPM', releaseLabel: '4.39', installedOn: '2024-08-21' },
      { envCode: 'CTPM', releaseLabel: '4.39', installedOn: '2024-07-01' },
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
      { envCode: 'PROD', releaseLabel: 'LIC 4.46.1', installedOn: '2027-01-28' },
    ]);
  });

  void it('reads a workbook saved by Excel (compressed, shared strings, title line)', () => {
    const file = readFileSync(new URL('fixtures/planning-excel.xlsx', import.meta.url));
    assert.deepEqual(parsePlanning(planningRows(file), ENVS), {
      releases: [
        { envCode: 'FTPM', releaseLabel: '4.40', installedOn: '2025-01-06' },
        { envCode: 'PROD', releaseLabel: 'LIC 4.40.1', installedOn: '2027-01-28' },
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
      { envCode: 'FTPM', releaseLabel: '4.45', installedOn: '2026-11-03' },
      { envCode: 'PROD', releaseLabel: '4.45', installedOn: '2026-10-15' },
    ]);
  });
});
