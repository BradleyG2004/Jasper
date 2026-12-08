import type { Environment } from '@eenv/shared';
import type * as React from 'react';

export const MIN_ROW_HEIGHT = 56;

interface GridEnvRowProps {
  environment: Environment;
  /** Mondays of the visible weeks. */
  weeks: readonly string[];
  /** Per visible week: true when no occupation of this row touches it. */
  emptyWeeks: readonly boolean[];
  height: number;
  onEmptyCellClick: (envCode: string, weekStart: string) => void;
  children?: React.ReactNode;
}

/** One environment: sticky name cell + a track spanning every week column. */
export function GridEnvRow({
  environment,
  weeks,
  emptyWeeks,
  height,
  onEmptyCellClick,
  children,
}: GridEnvRowProps) {
  return (
    <div role="row" className="contents">
      <div
        role="rowheader"
        className="eenv-grid-env flex flex-col justify-center px-3"
        style={{ height }}
      >
        <span className="text-[13px] font-semibold text-label">{environment.code}</span>
        {environment.label !== environment.code && (
          <span className="truncate text-[11px] text-label-2">{environment.label}</span>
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
                  title: 'Créer une occupation (bientôt)',
                  onClick: () => {
                    onEmptyCellClick(environment.code, monday);
                  },
                })}
                className="eenv-grid-cell"
              />
            );
          })}
        </div>
        {children}
      </div>
    </div>
  );
}
