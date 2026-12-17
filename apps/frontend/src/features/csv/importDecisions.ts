// Pure logic of the import review: what is still to settle, what will be written.
import type { ImportAnalysis, ImportDecisions } from '@eenv/shared';

/** Conflicts without one of their own choices. */
export function pendingCount(analysis: ImportAnalysis, decisions: ImportDecisions): number {
  return analysis.items.filter(
    (item) =>
      item.status === 'conflict' && !item.choices.some((c) => c.value === decisions[item.key]),
  ).length;
}

/** Lines the validation will write: new ones kept, conflicts settled otherwise than skip. */
export function plannedCounts(
  analysis: ImportAnalysis,
  decisions: ImportDecisions,
): { writes: number } {
  const writes = analysis.items.filter((item) => {
    const decision = decisions[item.key];
    if (item.status === 'new') return decision !== 'skip';
    return item.status === 'conflict' && decision !== undefined && decision !== 'skip';
  }).length;
  return { writes };
}
