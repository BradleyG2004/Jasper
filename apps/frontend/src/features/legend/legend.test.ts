import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { OccupationType } from '@eenv/shared';
import { typeGroups } from './legend.ts';

const type = (code: string, label: string, category: OccupationType['category']) =>
  ({ code, label, category }) as OccupationType;

void it('groups types by category, sorted, and drops empty groups', () => {
  const groups = typeGroups([
    type('refresh', 'Refresh', 'intervention'),
    type('derogation', 'Dérogations', 'intervention'),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.category, g.types.map((t) => t.code)]),
    [['intervention', ['derogation', 'refresh']]],
  );
});
