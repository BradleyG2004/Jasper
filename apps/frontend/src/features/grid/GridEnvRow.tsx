import type { Environment } from '@eenv/shared';
import type * as React from 'react';
import { capacityLabel, capacityShort } from '@/features/environments/envDisplay';
import { ReleaseChip } from '@/features/environments/ReleaseChip';

interface GridEnvRowProps {
  environment: Environment;
  /** Mondays of the visible weeks. */
  weeks: readonly string[];
  /** Per visible week: true when no occupation of this row touches it. */
  emptyWeeks: readonly boolean[];
  height: number;
  /** Left offset of today's line in the track, or null when today is outside the window. */
  todayPct: number | null;
  onEmptyCellClick: (envCode: string, weekStart: string) => void;
  children?: React.ReactNode;
}

/** One environment: sticky name cell + a track spanning every week column. */
export function GridEnvRow({
  environment,
  weeks,
  emptyWeeks,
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
        <span className="text-[13px] font-semibold text-label">{environment.code}</span>
        {environment.label !== environment.code && (
          <span className="truncate text-[11px] text-grid-text-2">{environment.label}</span>
        )}
        {(environment.currentRelease !== null || capacity !== null) && (
          <span className="mt-0.5 flex items-center gap-1">
            <ReleaseChip release={environment.currentRelease} />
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
          {weeks.map((monday, i) => {
            const empty = emptyWeeks[i] ?? true;
            return (
              <div
                key={monday}
                role="gridcell"
                data-empty={empty}
                {...(empty && {
                  title: 'Créer une campagne',
                  onClick: () => {
                    onEmptyCellClick(environment.code, monday);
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
