import type { Environment, EnvRelease, EnvVacation, Occupation } from '@eenv/shared';
import { PROD_ENV_CODE } from '@eenv/shared/reservations';
import { useMemo } from 'react';
import type * as React from 'react';
import { MepLine, MepRow, ReleaseMark, VacationBand } from './EnvMarks';
import { GridEnvRow } from './GridEnvRow';
import { GridHeader } from './GridHeader';
import {
  clusterDots,
  DOT_CLUSTER_PX,
  MIN_COLUMN_PX,
  minPxPerDay,
  periodColumns,
  rendersAsDot,
  type GridScale,
  type PeriodColumn,
} from './lib/scales';
import { releaseMarks, releaseOn, releasesOf, vacationSpan } from './lib/envMarks';
import {
  computeLayers,
  emptyColumns,
  GRID_ROW_HEIGHT,
  occupationSpan,
  placeSpan,
  ROW_LAYERS,
  fromDayNumber,
  todayDay,
  toDayNumber,
  type DaySpan,
  type GridWindow,
  type Placement,
} from './lib/weeks';
import { OccupationBlock } from './OccupationBlock';
import { OccupationDot } from './OccupationDot';
import { OverflowChip } from './OverflowChip';
import './grid.css';

export interface GridViewProps {
  environments: readonly Environment[];
  occupations: readonly Occupation[];
  /** Vacations around the window: hatched bands, never blocking. */
  vacations?: readonly EnvVacation[];
  /** P@ releases of every environment: the one in force and the installs in the window. */
  releases?: readonly EnvRelease[];
  scale: GridScale;
  /** First day of the first column. */
  start: string;
  columnsCount: number;
  onOccupationClick: (occupation: Occupation) => void;
  /** Click on an empty cell: environment and first day of the column. */
  onEmptyCellClick: (envCode: string, columnStart: string) => void;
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

interface PlacedDot {
  key: string;
  occupations: Occupation[];
  leftPct: number;
}

interface RowLayout {
  blocks: PlacedBlock[];
  chips: PlacedChip[];
  dots: PlacedDot[];
  emptyColumns: boolean[];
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

/** Short occupations become dots at their (visible) start day, clustered within 2 px. */
function layoutDots(
  inputs: readonly { item: Occupation; span: DaySpan }[],
  window: GridWindow,
  scale: GridScale,
): PlacedDot[] {
  const visible = inputs.filter(
    ({ span }) => span.start < window.start + window.days && span.end > window.start,
  );
  const dots = visible.map(({ item, span }) => ({ item, day: Math.max(span.start, window.start) }));
  return clusterDots(dots, DOT_CLUSTER_PX / minPxPerDay(scale)).map((cluster) => ({
    key: cluster.items.map((o) => o.id).join('|'),
    occupations: cluster.items,
    leftPct: ((cluster.day - window.start) / window.days) * 100,
  }));
}

function layoutRow(
  items: readonly Occupation[],
  window: GridWindow,
  columns: readonly DaySpan[],
  scale: GridScale,
): RowLayout {
  const inputs = items.map((item) => ({ item, span: occupationSpan(item) }));
  const isDot = ({ span }: { span: DaySpan }) => rendersAsDot(span.end - span.start, scale);
  const { layers, overflow } = computeLayers(
    inputs.filter((input) => !isDot(input)),
    window,
    ROW_LAYERS,
  );
  const blocks = layers.flatMap(({ item, layer }) => {
    const placement = placeSpan(occupationSpan(item), window);
    return placement ? [{ occupation: item, placement, band: layer }] : [];
  });
  const chips = overflow.flatMap((group) => {
    const placement = placeSpan(group.span, window);
    const key = group.items.map((o) => o.id).join('|');
    return placement ? [{ key, occupations: group.items, placement, band: ROW_LAYERS }] : [];
  });
  return {
    blocks,
    chips,
    dots: layoutDots(inputs.filter(isDot), window, scale),
    emptyColumns: emptyColumns(
      inputs.map((input) => input.span),
      columns,
    ),
  };
}

/** Layout of every row, computed once per [occupations, window] (never in the render loop). */
function layoutRows(
  occupations: readonly Occupation[],
  window: GridWindow,
  columns: readonly DaySpan[],
  scale: GridScale,
): Map<string, RowLayout> {
  const rows = new Map<string, RowLayout>();
  for (const [code, items] of groupByEnv(occupations)) {
    rows.set(code, layoutRow(items, window, columns, scale));
  }
  return rows;
}

/** Column widths proportional to their days, minimums too, so headers and tracks align. */
function columnTemplates(columns: readonly PeriodColumn[], scale: GridScale) {
  const average = columns.reduce((sum, c) => sum + c.days, 0) / Math.max(1, columns.length);
  const min = (c: PeriodColumn) => (MIN_COLUMN_PX[scale] * c.days) / average;
  return {
    outer: columns.map((c) => `minmax(${String(min(c))}px, ${String(c.days)}fr)`).join(' '),
    inner: columns.map((c) => `${String(c.days)}fr`).join(' '),
  };
}

/** Matrix view: environments in rows, periods (weeks to years) in columns. */
export function GridView({
  environments,
  occupations,
  vacations = [],
  releases = [],
  scale,
  start,
  columnsCount,
  onOccupationClick,
  onEmptyCellClick,
  highlight = null,
}: GridViewProps) {
  const highlighted = useMemo(() => new Set(highlight?.ids), [highlight]);
  const pulseOf = (ids: readonly string[]) =>
    highlight && ids.some((id) => highlighted.has(id)) ? highlight.nonce : undefined;
  const columns = useMemo(
    () => periodColumns(start, scale, columnsCount),
    [start, scale, columnsCount],
  );
  const { window, spans } = useMemo(() => {
    const first = toDayNumber(start);
    const daySpans: DaySpan[] = [];
    let cursor = first;
    for (const column of columns) {
      daySpans.push({ start: cursor, end: cursor + column.days });
      cursor += column.days;
    }
    return { window: { start: first, days: cursor - first }, spans: daySpans };
  }, [columns, start]);
  const rows = useMemo(
    () => layoutRows(occupations, window, spans, scale),
    [occupations, window, spans, scale],
  );
  const allEmpty = useMemo(() => columns.map(() => true), [columns]);
  const today = todayDay();
  const todayOffset = toDayNumber(today) - window.start;
  // Middle of today's column, so the line reads as "today" rather than a day boundary.
  const todayPct =
    todayOffset >= 0 && todayOffset < window.days
      ? ((todayOffset + 0.5) / window.days) * 100
      : null;
  // The env cell names the release in force on today, or on the window edge nearest to it.
  const releaseDay = fromDayNumber(
    Math.min(Math.max(toDayNumber(today), window.start), window.start + window.days - 1),
  );
  const marks = useMemo(() => {
    const byEnv = new Map<
      string,
      { current: EnvRelease | null; installs: ReturnType<typeof releaseMarks> }
    >();
    for (const environment of environments) {
      const sorted = releasesOf(releases, environment.code);
      byEnv.set(environment.code, {
        current: releaseOn(sorted, releaseDay),
        installs: releaseMarks(sorted, window),
      });
    }
    return byEnv;
  }, [environments, releases, releaseDay, window]);
  // PROD go-lives (MEP of the major releases): a row of labels and a line across every row.
  const meps = useMemo(
    () => releaseMarks(releasesOf(releases, PROD_ENV_CODE), window),
    [releases, window],
  );
  const vacationBands = useMemo(
    () =>
      vacations.flatMap((vacation) => {
        const placement = placeSpan(vacationSpan(vacation), window);
        return placement ? [{ vacation, placement }] : [];
      }),
    [vacations, window],
  );
  const templates = columnTemplates(columns, scale);
  // CSS custom properties are not part of React's CSSProperties type.
  const style = {
    '--weeks-count': columnsCount,
    '--grid-columns': templates.outer,
    '--grid-cells': templates.inner,
  } as React.CSSProperties;

  return (
    <div
      role="grid"
      aria-label="Occupation des environnements par période"
      className="eenv-grid"
      data-scale={scale}
      style={style}
    >
      <GridHeader columns={columns} scale={scale} today={today} />
      {meps.length > 0 && <MepRow meps={meps} />}
      {environments.map((environment) => {
        const row = rows.get(environment.code);
        const envMarks = marks.get(environment.code);
        return (
          <GridEnvRow
            key={environment.id}
            environment={environment}
            release={envMarks?.current ?? environment.currentRelease}
            columns={columns}
            emptyColumns={row?.emptyColumns ?? allEmpty}
            height={GRID_ROW_HEIGHT}
            todayPct={todayPct}
            onEmptyCellClick={onEmptyCellClick}
          >
            {vacationBands
              .filter(({ vacation }) => vacation.envCode === environment.code)
              .map(({ vacation, placement }) => (
                <VacationBand key={vacation.id} vacation={vacation} placement={placement} />
              ))}
            {meps.map(({ release, leftPct }) => (
              <MepLine key={release.id} leftPct={leftPct} />
            ))}
            {envMarks?.installs.map(({ release, leftPct }) => (
              <ReleaseMark key={release.id} release={release} leftPct={leftPct} />
            ))}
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
            {row?.dots.map((dot) => (
              <OccupationDot
                key={dot.key}
                occupations={dot.occupations}
                leftPct={dot.leftPct}
                pulseNonce={pulseOf(dot.occupations.map((o) => o.id))}
                onOccupationClick={onOccupationClick}
              />
            ))}
          </GridEnvRow>
        );
      })}
    </div>
  );
}
