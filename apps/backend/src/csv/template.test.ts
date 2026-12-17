import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OCCUPATION_COLUMNS, RESERVATION_COLUMNS } from './schemas.js';
import { occupationTemplate, reservationTemplate, type TemplateLists } from './template.js';

const LISTS: TemplateLists = {
  environments: ['CTPM', 'PERF', 'PROD'],
  bookableEnvironments: ['CTPM', 'PERF'],
  types: ['utilisation', 'update'],
  applications: ['PLEIADE-GD'],
  teams: ['DPI', 'Équipe & co'],
  testTypes: ['Recette fonctionnelle'],
};

/** The entry sheet XML (the zip is stored, so its text is readable as is). */
function entrySheet(file: Buffer): string {
  const text = file.toString('utf8');
  const start = text.indexOf('<worksheet');
  return text.slice(start, text.indexOf('</worksheet>', start));
}

const headers = (xml: string) =>
  [...(/<row r="1">(.*?)<\/row>/.exec(xml)?.[1] ?? '').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(
    (m) => m[1],
  );

void describe('import templates', () => {
  void it('lays out the CSV columns of each import, in order', () => {
    assert.deepEqual(headers(entrySheet(occupationTemplate(LISTS))), [...OCCUPATION_COLUMNS]);
    assert.deepEqual(headers(entrySheet(reservationTemplate(LISTS))), [...RESERVATION_COLUMNS]);
  });

  void it('offers the catalogue as drop-down lists and checks the dates', () => {
    const xml = entrySheet(reservationTemplate(LISTS));
    assert.match(xml, /type="list"[^>]*sqref="C2:C501"><formula1>Listes!\$A\$2:\$A\$3</);
    assert.match(xml, /type="date"[^>]*sqref="G2:G501"/);
    assert.match(xml, /<col min="1" max="1"[^>]*style="3"\/>/, 'text columns stay text in Excel');
    const file = reservationTemplate(LISTS).toString('utf8');
    assert.ok(file.includes('Équipe &amp; co'), 'labels are escaped');
    assert.ok(!file.includes('>PROD<'), 'PROD is never offered for a request');
  });
});
