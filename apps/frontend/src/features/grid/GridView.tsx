import type { Environment, Occupation } from '@eenv/shared';
import { useMemo } from 'react';
import type * as React from 'react';
import { GridEnvRow, MIN_ROW_HEIGHT } from './GridEnvRow';
import { GridHeader } from './GridHeader';
import { addDays, DAYS_PER_WEEK, todayDay } from './lib/weeks';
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

/** Matrix view: environments in rows, weeks (graduated in days) in columns. */
export function GridView({ environments, weekStart, weeksCount, onEmptyCellClick }: GridViewProps) {
  const weeks = useMemo(
    () => Array.from({ length: weeksCount }, (_, i) => addDays(weekStart, i * DAYS_PER_WEEK)),
    [weekStart, weeksCount],
  );
  const today = todayDay();
  const allEmpty = useMemo(() => weeks.map(() => true), [weeks]);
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
      {environments.map((environment) => (
        <GridEnvRow
          key={environment.id}
          environment={environment}
          weeks={weeks}
          emptyWeeks={allEmpty}
          height={MIN_ROW_HEIGHT}
          onEmptyCellClick={onEmptyCellClick}
        />
      ))}
    </div>
  );
}
