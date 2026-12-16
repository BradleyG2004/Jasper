import type { Environment, EnvRelease } from '@eenv/shared';
import type * as React from 'react';
import { Link } from 'react-router';
import { capacityLabel, capacityShort } from '@/features/environments/envDisplay';
import { ReleaseChip } from '@/features/environments/ReleaseChip';
import type { PeriodColumn } from './lib/scales';

interface GridEnvRowProps {
  environment: Environment;
  /** P@ release in force over the displayed period. */
  release: EnvRelease | null;
  columns: readonly PeriodColumn[];
  /** Per visible column: true when no occupation of this row touches it. */
  emptyColumns: readonly boolean[];
  height: number;
  /** Left offset of today's line in the track, or null when today is outside the window. */
  todayPct: number | null;
  onEmptyCellClick: (envCode: string, columnStart: string) => void;
  children?: React.ReactNode;
}

/** One environment: sticky name cell + a track spanning every column. */
export function GridEnvRow({
  environment,
  release,
  columns,
  emptyColumns,
  height,
  todayPct,
  onEmptyCellClick,
  children,
}: GridEnvRowProps) {
  const capacity = capacityLabel(environment);
  return (
    <div role="row" className="contents">
      <div
        role="rowheader"
        className="eenv-grid-env flex flex-col justify-center px-3"
        style={{ height }}
      >
        <Link
          to={`/environments/${encodeURIComponent(environment.code)}`}
          title={`Voir ${environment.code} : applications et versions déployées`}
          className="w-fit text-[13px] font-semibold text-label underline-offset-2 outline-none hover:text-brand-text hover:underline focus-visible:ring-4 focus-visible:ring-ring"
        >
          {environment.code}
        </Link>
        {environment.label !== environment.code && (
          <span className="truncate text-[11px] text-grid-text-2">{environment.label}</span>
        )}
        {(release !== null || capacity !== null) && (
          <span className="mt-0.5 flex items-center gap-1">
            <ReleaseChip release={release} />
            {capacity !== null && (
              <span className="truncate text-[10px] text-grid-text-2" title={capacity}>
                {capacityShort(environment)}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="eenv-grid-track" style={{ height }}>
        <div className="eenv-grid-cells">
          {columns.map(({ start }, i) => {
            const empty = emptyColumns[i] ?? true;
            return (
              <div
                key={start}
                role="gridcell"
                data-empty={empty}
                {...(empty && {
                  title: 'Créer une campagne',
                  onClick: () => {
                    onEmptyCellClick(environment.code, start);
                  },
                })}
                className="eenv-grid-cell"
              />
            );
          })}
        </div>
        {todayPct !== null && (
          <div className="eenv-grid-today" style={{ left: `${String(todayPct)}%` }} aria-hidden />
        )}
        {children}
      </div>
    </div>
  );
}
