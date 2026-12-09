import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { Scrubber } from './scrubber.js';
import { executeTool, type ToolContext } from './tools.js';

/** A pool that must not be reached: the tool has to refuse before querying. */
const UNREACHABLE_POOL = {
  query: () => Promise.reject(new Error('the database must not be queried')),
} as unknown as Pool;

const context: ToolContext = {
  pool: UNREACHABLE_POOL,
  scrubber: new Scrubber(),
  catalog: { environments: [], types: [] },
  today: '2026-12-08',
};

void describe('search_occupations date order', () => {
  void it('refuses an end before today when start_date is omitted (never "free" by mistake)', async () => {
    const outcome = await executeTool('search_occupations', { end_date: '2026-12-06' }, context);
    assert.equal(outcome.kind, 'error');
    assert.match(String(outcome.result.error), /fin précède le début/);
  });

  void it('refuses an end before an explicit start', async () => {
    const outcome = await executeTool(
      'search_occupations',
      { start_date: '2026-12-10', end_date: '2026-12-09' },
      context,
    );
    assert.equal(outcome.kind, 'error');
  });
});
