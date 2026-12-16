import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpError } from '../http/errors.js';
import { decodeUtf8, parseCsv, toCsv } from './parse.js';
import { issuesOf, occupationRowSchema } from './schemas.js';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const httpCode = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    if (err instanceof HttpError) return err.code;
    throw err;
  }
  return undefined;
};

void describe('csv parsing', () => {
  void it('reads UTF-8 with or without BOM, and refuses Windows-1252', () => {
    assert.equal(decodeUtf8(bytes('\uFEFFé;b')), 'é;b');
    assert.equal(decodeUtf8(bytes('é;b')), 'é;b');
    // « é » in Windows-1252 is the single byte 0xE9: not valid UTF-8.
    assert.equal(
      httpCode(() => decodeUtf8(new Uint8Array([0x61, 0xe9, 0x3b]))),
      'CSV_ENCODING',
    );
  });

  void it('numbers lines as Excel does and skips blank lines', () => {
    const rows = parseCsv('A;B\r\n1;x\r\n\r\n;  \r\n2;y\r\n', ['a', 'b']);
    assert.deepEqual(
      rows.map((r) => [r.line, r.values.a]),
      [
        [2, '1'],
        [5, '2'],
      ],
    );
  });

  void it('counts the line breaks of quoted cells', () => {
    const rows = parseCsv('a;b\r\n1;"deux\r\nlignes"\r\n2;y\r\n', ['a']);
    assert.deepEqual(
      rows.map((r) => r.line),
      [2, 4],
    );
  });

  void it('names missing columns and hints at the separator', () => {
    assert.equal(
      httpCode(() => parseCsv('a;b\n1;2', ['a', 'c'])),
      'CSV_HEADER',
    );
    try {
      parseCsv('a,b\n1,2', ['a']);
      assert.fail('expected CSV_HEADER');
    } catch (err) {
      assert.ok(err instanceof HttpError);
      assert.match(err.message, /séparateur attendu est « ; »/);
    }
  });

  void it('writes BOM, ; and CRLF, and neutralises formulas', () => {
    const text = toCsv(
      ['a', 'b'],
      [
        ['=SUM(A1)', null],
        ['x;y', 3],
      ],
    );
    assert.ok(text.startsWith('\uFEFFa;b\r\n'));
    assert.ok(text.includes(`"'=SUM(A1)";`), text);
    assert.ok(text.endsWith('"x;y";3'), text);
  });
});

void describe('occupation row schema', () => {
  const base = {
    environment_code: 'ctpm',
    type_code: 'Refresh',
    start_at: '2026-12-15',
    end_at: '2026-12-16',
    title: 'Refresh',
    author_email: 'Ops@Example.com',
  };

  void it('normalises codes and makes a date-only end inclusive', () => {
    const row = occupationRowSchema.parse(base);
    assert.equal(row.environment_code, 'CTPM');
    assert.equal(row.type_code, 'refresh');
    assert.equal(row.author_email, 'ops@example.com');
    assert.equal(row.status, 'active');
    assert.equal(row.start.toISOString(), '2026-12-15T00:00:00.000Z');
    assert.equal(row.end.toISOString(), '2026-12-17T00:00:00.000Z');
  });

  void it('reads the French dates of an Excel file saved as CSV', () => {
    const row = occupationRowSchema.parse({
      ...base,
      start_at: '15/12/2026',
      end_at: '16/12/2026',
    });
    assert.equal(row.start.toISOString(), '2026-12-15T00:00:00.000Z');
    assert.equal(row.end.toISOString(), '2026-12-17T00:00:00.000Z');
  });

  void it('drops the apostrophe the export puts before a formula-like cell', () => {
    assert.equal(occupationRowSchema.parse({ ...base, title: "'- étape 1" }).title, '- étape 1');
    assert.equal(occupationRowSchema.parse({ ...base, title: "l'appli" }).title, "l'appli");
  });

  void it('reports problems in CSV terms', () => {
    const result = occupationRowSchema.safeParse({ ...base, title: ' ', start_at: 'demain' });
    assert.ok(!result.success);
    assert.deepEqual(issuesOf(result.error).sort(), [
      'start_at : date attendue (16/12/2026, 2026-12-16 ou 2026-12-16T08:00:00Z)',
      'title : valeur obligatoire',
    ]);
    const reversed = occupationRowSchema.safeParse({
      ...base,
      start_at: '2026-12-15T10:00:00Z',
      end_at: '2026-12-15T09:00:00Z',
    });
    assert.ok(!reversed.success);
    assert.deepEqual(issuesOf(reversed.error), ['end_at doit suivre start_at']);
  });
});
