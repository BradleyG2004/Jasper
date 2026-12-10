import assert from 'node:assert/strict';
import { it } from 'node:test';
import { previewRows } from './csvPreview.ts';

void it('keeps the header and the first rows, without BOM or blank lines', () => {
  const text = '\uFEFFa;b\r\n"1";x\r\n\r\n2;y\n3;z';
  assert.deepEqual(previewRows(text, 2), [
    ['a', 'b'],
    ['1', 'x'],
    ['2', 'y'],
  ]);
});
