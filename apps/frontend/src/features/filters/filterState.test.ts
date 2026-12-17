import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFilters } from './filterState.ts';

const TODAY = '2026-12-17';

void describe('parseFilters view', () => {
  void it('keeps grid and list', () => {
    assert.equal(parseFilters('?view=list', 'grid', TODAY).view, 'list');
    assert.equal(parseFilters('?view=grid', 'list', TODAY).view, 'grid');
  });

  void it('opens the grid for the removed month and week views and the legacy period', () => {
    for (const search of ['?view=month', '?view=week', '?period=custom&from=2026-12-01']) {
      assert.equal(parseFilters(search, 'list', TODAY).view, 'grid', search);
    }
  });

  void it('falls back on the stored view when the URL names none', () => {
    assert.equal(parseFilters('', 'list', TODAY).view, 'list');
  });
});
