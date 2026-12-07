import type { DatesSetArg } from '@fullcalendar/core';
import type FullCalendar from '@fullcalendar/react';
import type { Occupation } from '@eenv/shared';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useMemo, useRef, useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  useEnvironments,
  useOccupations,
  useOccupationTypes,
  type VisibleRange,
} from '@/hooks/useCalendarData';
import { matchesQuery } from '@/features/filters/filterState';
import { useFilterState } from '@/features/filters/useFilterState';
import { JasperDraftCard } from '@/features/jasper/JasperDraftCard';
import { JasperHighlight } from '@/features/jasper/JasperHighlight';
import { JasperLauncher } from '@/features/jasper/JasperLauncher';
import { JasperPanel } from '@/features/jasper/JasperPanel';
import { useJasper } from '@/features/jasper/jasperStore';
import { capitalize } from '@/lib/format';
import { CalendarToolbar, type CalendarViewType } from './CalendarToolbar';
import { CalendarView } from './CalendarView';
import { EnvFilter } from './EnvFilter';
import { OccupationDetailsModal } from './OccupationDetailsModal';
import { TypeLegend } from './TypeLegend';

const INITIAL_VIEW: CalendarViewType = 'dayGridMonth';

export function CalendarPage() {
  const calendarRef = useRef<FullCalendar>(null);
  const [view, setView] = useState<CalendarViewType>(INITIAL_VIEW);
  const [periodTitle, setPeriodTitle] = useState('');
  const [range, setRange] = useState<VisibleRange | null>(null);
  const { filters, update } = useFilterState();
  const [selected, setSelected] = useState<Occupation | null>(null);

  const { dismissDraft } = useJasper();
  const environments = useEnvironments();
  const types = useOccupationTypes();
  const occupations = useOccupations(range, filters.envs, filters.types);
  const visible = useMemo(
    () => (occupations.data ?? []).filter((o) => matchesQuery(o, filters.q)),
    [occupations.data, filters.q],
  );

  const calendar = () => calendarRef.current?.getApi();

  const handleDatesSet = (arg: DatesSetArg) => {
    setPeriodTitle(capitalize(arg.view.title));
    setRange({ from: arg.start.toISOString(), to: arg.end.toISOString() });
  };

  const handleViewChange = (next: CalendarViewType) => {
    setView(next);
    calendar()?.changeView(next);
  };

  return (
    <AppLayout
      title={periodTitle || 'Calendrier'}
      actions={
        <CalendarToolbar
          view={view}
          onViewChange={handleViewChange}
          onPrev={() => calendar()?.prev()}
          onNext={() => calendar()?.next()}
          onToday={() => calendar()?.today()}
        />
      }
    >
      <Card className="flex flex-col gap-4 p-0">
        <div className="flex flex-col gap-3 px-5 pt-4">
          {environments.data && (
            <EnvFilter
              environments={environments.data}
              selected={filters.envs}
              onChange={(envs) => {
                update({ envs });
              }}
            />
          )}
          <div className="flex min-h-5 items-center gap-3">
            {types.data && <TypeLegend types={types.data} />}
            {occupations.isFetching && (
              <Loader2 className="size-3.5 animate-spin text-label-3" aria-label="Chargement" />
            )}
          </div>
          {occupations.isError && (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-control bg-humanis/10 px-3 py-2 text-[13px] text-label"
            >
              <AlertTriangle className="size-4 text-humanis" aria-hidden />
              <span className="flex-1">
                Impossible de charger les occupations : {occupations.error.message}. L’API et MySQL
                sont-ils lancés ?
              </span>
              <Button variant="secondary" size="sm" onClick={() => void occupations.refetch()}>
                Réessayer
              </Button>
            </div>
          )}
        </div>
        <div className="px-2 pb-2">
          <CalendarView
            ref={calendarRef}
            occupations={visible}
            initialView={INITIAL_VIEW}
            onDatesSet={handleDatesSet}
            onOccupationClick={setSelected}
          />
        </div>
      </Card>
      <OccupationDetailsModal
        occupation={selected}
        onClose={() => {
          setSelected(null);
        }}
      />
      <JasperHighlight calendarRef={calendarRef} />
      <JasperLauncher />
      <JasperPanel
        renderDraft={(block) => (
          <AnimatePresence>
            {!block.dismissed && (
              <JasperDraftCard
                kind={block.draftKind}
                preview={block.preview}
                onReject={() => {
                  dismissDraft(block.actionId);
                }}
              />
            )}
          </AnimatePresence>
        )}
      />
    </AppLayout>
  );
}
