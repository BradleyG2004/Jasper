import assert from 'node:assert/strict';
import { it } from 'node:test';
import { csvBounds } from './export.js';

void it('writes whole days as inclusive dates, the way the import reads them', () => {
  assert.deepEqual(csvBounds('2026-12-15T00:00:00.000Z', '2026-12-17T00:00:00.000Z', true), [
    '2026-12-15',
    '2026-12-16',
  ]);
  assert.deepEqual(csvBounds('2026-12-15T08:00:00.000Z', '2026-12-15T12:00:00.000Z', false), [
    '2026-12-15T08:00:00.000Z',
    '2026-12-15T12:00:00.000Z',
  ]);
});
