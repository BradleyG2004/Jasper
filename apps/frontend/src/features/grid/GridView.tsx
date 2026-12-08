import type { Environment, Occupation } from '@eenv/shared';
import { useMemo } from 'react';
import type * as React from 'react';
import { GridEnvRow } from './GridEnvRow';
import { GridHeader } from './GridHeader';
import {
  addDays,
  DAYS_PER_WEEK,
  emptyWeeks,
  occupationSpan,
  placeSpan,
  rowHeight,
  todayDay,
  toDayNumber,
  type GridWindow,
  type Placement,
} from './lib/weeks';
import { OccupationBlock } from './OccupationBlock';
import './grid.css';

export interface GridViewProps {
  environments: readonly Environment[];
  occupations: readonly Occupation[];
  /** Monday of the first visible week. */
  weekStart: string;
  weeksCount: number;
  onOccupationClick: (occupation: Occupation) => void;
  onEmptyCellClick: (envCode: string, weekStart: string) => void;
}

interface PlacedBlock {
  occupation: Occupation;
  placement: Placement;
  band: number;
}

interface RowLayout {
  blocks: PlacedBlock[];
  emptyWeeks: boolean[];
  height: number;
}

/** Layout of every row, computed once per [occupations, window] (never in the render loop). */
function layoutRows(
  occupations: readonly Occupation[],
  window: GridWindow,
): Map<string, RowLayout> {
  const byEnv = new Map<string, Occupation[]>();
  for (const occupation of occupations) {
    const code = occupation.environment.code;
    byEnv.set(code, [...(byEnv.get(code) ?? []), occupation]);
  }
  const rows = new Map<string, RowLayout>();
  for (const [code, items] of byEnv) {
    const spans = items.map(occupationSpan);
    const blocks = items.flatMap((occupation, i) => {
      const span = spans[i];
      const placement = span ? placeSpan(span, window) : null;
      return placement ? [{ occupation, placement, band: 0 }] : [];
    });
    rows.set(code, { blocks, emptyWeeks: emptyWeeks(spans, window), height: rowHeight(0) });
  }
  return rows;
}

/** Matrix view: environments in rows, weeks (graduated in days) in columns. */
export function GridView({
  environments,
  occupations,
  weekStart,
  weeksCount,
  onOccupationClick,
  onEmptyCellClick,
}: GridViewProps) {
  const weeks = useMemo(
    () => Array.from({ length: weeksCount }, (_, i) => addDays(weekStart, i * DAYS_PER_WEEK)),
    [weekStart, weeksCount],
  );
  const rows = useMemo(
    () =>
      layoutRows(occupations, {
        start: toDayNumber(weekStart),
        days: weeksCount * DAYS_PER_WEEK,
      }),
    [occupations, weekStart, weeksCount],
  );
  const allEmpty = useMemo(() => weeks.map(() => true), [weeks]);
  const today = todayDay();
  // CSS custom properties are not part of React's CSSProperties type.
  const style = { '--weeks-count': weeksCount } as React.CSSProperties;

  return (
    <div
      role="grid"
      aria-label="Occupation des environnements par semaine"
      className="eenv-grid"
      style={style}
    >
      <GridHeader weeks={weeks} today={today} />
      {environments.map((environment) => {
        const row = rows.get(environment.code);
        return (
          <GridEnvRow
            key={environment.id}
            environment={environment}
            weeks={weeks}
            emptyWeeks={row?.emptyWeeks ?? allEmpty}
            height={row?.height ?? rowHeight(0)}
            onEmptyCellClick={onEmptyCellClick}
          >
            {row?.blocks.map(({ occupation, placement, band }) => (
              <OccupationBlock
                key={occupation.id}
                occupation={occupation}
                placement={placement}
                band={band}
                onClick={onOccupationClick}
              />
            ))}
          </GridEnvRow>
        );
      })}
    </div>
  );
}
