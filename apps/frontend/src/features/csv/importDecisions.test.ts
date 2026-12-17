import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ImportAnalysis, ImportItem } from '@eenv/shared';
import { pendingCount, plannedCounts } from './importDecisions.ts';

const item = (key: string, status: ImportItem['status']): ImportItem => ({
  key,
  rowNumber: Number(key),
  label: key,
  status,
  issues: [],
  choices:
    status === 'conflict'
      ? [
          { value: 'file', label: 'Fichier' },
          { value: 'skip', label: 'Ignorer' },
        ]
      : [],
});
const ANALYSIS: ImportAnalysis = {
  items: [item('2', 'new'), item('3', 'new'), item('4', 'same'), item('5', 'conflict')],
  failedRows: [],
};

void describe('import decisions', () => {
  void it('waits for a valid choice on every conflict', () => {
    assert.equal(pendingCount(ANALYSIS, {}), 1);
    assert.equal(pendingCount(ANALYSIS, { 5: 'replace:x' }), 1);
    assert.equal(pendingCount(ANALYSIS, { 5: 'skip' }), 0);
  });

  void it('counts the new lines kept and the conflicts settled with a change', () => {
    assert.deepEqual(plannedCounts(ANALYSIS, {}), { writes: 2 });
    assert.deepEqual(plannedCounts(ANALYSIS, { 3: 'skip', 5: 'file' }), { writes: 2 });
    assert.deepEqual(plannedCounts(ANALYSIS, { 2: 'skip', 3: 'skip', 5: 'skip' }), { writes: 0 });
  });
});
