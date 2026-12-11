import type { Environment, Occupation } from '@eenv/shared';
import { useMemo } from 'react';
import type * as React from 'react';
import { GridEnvRow } from './GridEnvRow';
import { GridHeader } from './GridHeader';
import {
  addDays,
  computeLayers,
  DAYS_PER_WEEK,
  emptyWeeks,
  MAX_LAYERS,
  occupationSpan,
  placeSpan,
  rowHeight,
  todayDay,
  toDayNumber,
  type GridWindow,
  type Placement,
} from './lib/weeks';
import { OccupationBlock } from './OccupationBlock';
import { OverflowChip } from './OverflowChip';
import './grid.css';

export interface GridViewProps {
  environments: readonly Environment[];
  occupations: readonly Occupation[];
  /** Monday of the first visible week. */
  weekStart: string;
  weeksCount: number;
  onOccupationClick: (occupation: Occupation) => void;
  onEmptyCellClick: (envCode: string, weekStart: string) => void;
  /** Jasper `highlight_cells`: these occupations pulse; `nonce` replays the pulse. */
  highlight?: { ids: readonly string[]; nonce: number } | null;
}

interface PlacedBlock {
  occupation: Occupation;
  placement: Placement;
  band: number;
}

interface PlacedChip {
  key: string;
  occupations: Occupation[];
  placement: Placement;
  band: number;
}

interface RowLayout {
  blocks: PlacedBlock[];
  chips: PlacedChip[];
  emptyWeeks: boolean[];
  height: number;
}

function groupByEnv(occupations: readonly Occupation[]): Map<string, Occupation[]> {
  const byEnv = new Map<string, Occupation[]>();
  for (const occupation of occupations) {
    const code = occupation.environment.code;
    const list = byEnv.get(code);
    if (list) list.push(occupation);
    else byEnv.set(code, [occupation]);
  }
  return byEnv;
}

function layoutRow(items: readonly Occupation[], window: GridWindow): RowLayout {
  const inputs = items.map((item) => ({ item, span: occupationSpan(item) }));
  const { layers, overflow, maxBand } = computeLayers(inputs, window);
  const blocks = layers.flatMap(({ item, layer }) => {
    const placement = placeSpan(occupationSpan(item), window);
    return placement ? [{ occupation: item, placement, band: layer }] : [];
  });
  const chips = overflow.flatMap((group) => {
    const placement = placeSpan(group.span, window);
    const key = group.items.map((o) => o.id).join('|');
    return placement ? [{ key, occupations: group.items, placement, band: MAX_LAYERS }] : [];
  });
  return {
    blocks,
    chips,
    emptyWeeks: emptyWeeks(
      inputs.map((input) => input.span),
      window,
    ),
    height: rowHeight(maxBand),
  };
}

/** Layout of every row, computed once per [occupations, window] (never in the render loop). */
function layoutRows(
  occupations: readonly Occupation[],
  window: GridWindow,
): Map<string, RowLayout> {
  const rows = new Map<string, RowLayout>();
  for (const [code, items] of groupByEnv(occupations)) rows.set(code, layoutRow(items, window));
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
  highlight = null,
}: GridViewProps) {
  const highlighted = useMemo(() => new Set(highlight?.ids), [highlight]);
  const pulseOf = (ids: readonly string[]) =>
    highlight && ids.some((id) => highlighted.has(id)) ? highlight.nonce : undefined;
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
  const windowDays = weeksCount * DAYS_PER_WEEK;
  const todayOffset = toDayNumber(today) - toDayNumber(weekStart);
  // Middle of today's column, so the line reads as "today" rather than a day boundary.
  const todayPct =
    todayOffset >= 0 && todayOffset < windowDays ? ((todayOffset + 0.5) / windowDays) * 100 : null;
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
            todayPct={todayPct}
            onEmptyCellClick={onEmptyCellClick}
          >
            {row?.blocks.map(({ occupation, placement, band }) => (
              <OccupationBlock
                key={occupation.id}
                occupation={occupation}
                placement={placement}
                band={band}
                pulseNonce={pulseOf([occupation.id])}
                onClick={onOccupationClick}
              />
            ))}
            {row?.chips.map((chip) => (
              <OverflowChip
                key={chip.key}
                occupations={chip.occupations}
                placement={chip.placement}
                band={chip.band}
                pulseNonce={pulseOf(chip.occupations.map((o) => o.id))}
                onOccupationClick={onOccupationClick}
              />
            ))}
          </GridEnvRow>
        );
      })}
    </div>
  );
}
