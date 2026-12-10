import type { DatesSetArg } from '@fullcalendar/core';
import type FullCalendar from '@fullcalendar/react';
import type { Occupation, ReservationDraftBody } from '@eenv/shared';
import type { OccupationPatch } from '@eenv/shared/reservations';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { Plus, WarningDiamond } from 'pixelarticons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/toast';
import { FilterBanner } from '@/features/filters/FilterBanner';
import { matchesQuery } from '@/features/filters/filterState';
import { applyCalendarView, fullCalendarView } from '@/features/filters/calendarView';
import { useFilterState } from '@/features/filters/useFilterState';
import { GridView } from '@/features/grid/GridView';
import { ViewSwitcher } from '@/features/grid/ViewSwitcher';
import { addDays, DAYS_PER_WEEK, windowTitle } from '@/features/grid/lib/weeks';
import { useWeeksCount } from '@/features/grid/useWeeksCount';
import { WeekNavigator } from '@/features/grid/WeekNavigator';
import { JasperDraftCard } from '@/features/jasper/JasperDraftCard';
import { JasperHighlight } from '@/features/jasper/JasperHighlight';
import { JasperLauncher } from '@/features/jasper/JasperLauncher';
import { JasperPanel } from '@/features/jasper/JasperPanel';
import { useJasper } from '@/features/jasper/jasperStore';
import { useAuth } from '@/features/auth/useAuth';
import { RESERVATIONS_KEY } from '@/features/reservations/reservationKeys';
import {
  useEnvironments,
  useOccupations,
  useOccupationTypes,
  type VisibleRange,
} from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { capitalize } from '@/lib/format';
import { CalendarToolbar } from './CalendarToolbar';
import { CalendarView } from './CalendarView';
import { OccupationCreateModal, type CreateRequest } from './OccupationCreateModal';
import { OccupationDetailsModal } from './OccupationDetailsModal';
import { formOfDraft, patchOfDraft } from './occupationEdit';

function dayStartIso(day: string): string {
  return `${day}T00:00:00.000Z`;
}

/** Type preselected in a new occupation: an intervention, the usual direct booking. */
const DEFAULT_TYPE = 'intervention';

export function CalendarPage() {
  const calendarRef = useRef<FullCalendar>(null);
  const { filters, update, reset } = useFilterState();
  const [periodTitle, setPeriodTitle] = useState('');
  const [range, setRange] = useState<VisibleRange | null>(null);
  const [selected, setSelected] = useState<Occupation | null>(null);
  // A Jasper creation draft is dismissed once its occupation exists.
  const [creating, setCreating] = useState<(CreateRequest & { actionId?: string }) | null>(null);

  const { state: jasper, dismissDraft } = useJasper();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const applyReservation = useMutation({
    mutationFn: ({ body }: { actionId: string; body: ReservationDraftBody }) =>
      api.createReservation(body),
    onSuccess: (_created, { actionId }) => {
      toast('Demande envoyée : à suivre dans Mes demandes');
      dismissDraft(actionId);
      void queryClient.invalidateQueries({ queryKey: RESERVATIONS_KEY });
    },
    onError: (error) => {
      toast(`Demande refusée : ${error.message}`, 'error');
    },
  });
  const applyOccupation = useMutation({
    mutationFn: ({
      occupationId,
      change,
    }: {
      actionId: string;
      occupationId: string;
      change: OccupationPatch;
    }) => api.updateOccupation(occupationId, change),
    onSuccess: (saved, { actionId }) => {
      toast(saved.status === 'cancelled' ? 'Occupation annulée' : 'Occupation modifiée');
      dismissDraft(actionId);
      void queryClient.invalidateQueries({ queryKey: ['occupations'] });
    },
    onError: (error) => {
      toast(`Modification refusée : ${error.message}`, 'error');
    },
  });
  const environments = useEnvironments();
  const types = useOccupationTypes();
  const isValideur = user?.role === 'valideur';
  /** Blank occupation on `envCode` (first environment by default), from `start` to `end`. */
  const openCreate = (start: string, end: string, envCode?: string) => {
    const typeCode = types.data?.some((t) => t.code === DEFAULT_TYPE)
      ? DEFAULT_TYPE
      : (types.data?.[0]?.code ?? '');
    setCreating({
      source: 'ui',
      initial: {
        envCode: envCode ?? environments.data?.[0]?.code ?? '',
        typeCode,
        startDate: start,
        endDate: end,
        title: '',
        description: '',
        requesterUpn: '',
      },
    });
  };
  const isGrid = filters.view === 'grid';
  const gridStart = filters.weekStart;
  const weeksCount = useWeeksCount();
  const gridRange = useMemo<VisibleRange>(
    () => ({
      from: dayStartIso(gridStart),
      to: dayStartIso(addDays(gridStart, weeksCount * DAYS_PER_WEEK)),
    }),
    [gridStart, weeksCount],
  );
  const gridEnvironments = useMemo(() => {
    const all = environments.data ?? [];
    return filters.envs.length === 0 ? all : all.filter((e) => filters.envs.includes(e.code));
  }, [environments.data, filters.envs]);
  const occupations = useOccupations(isGrid ? gridRange : range, filters.envs, filters.types);
  const visible = useMemo(
    () => (occupations.data ?? []).filter((o) => matchesQuery(o, filters.q)),
    [occupations.data, filters.q],
  );

  // Month <-> week while FullCalendar stays mounted (an external widget, hence an effect).
  // Deferred to a microtask: changeView flushes React synchronously, not allowed in a commit.
  const { view } = filters;
  useEffect(() => {
    if (view === 'grid') return;
    let cancelled = false;
    queueMicrotask(() => {
      const api = calendarRef.current?.getApi();
      if (!cancelled && api) applyCalendarView(api, view);
    });
    return () => {
      cancelled = true;
    };
  }, [view]);

  const calendar = () => calendarRef.current?.getApi();

  const handleDatesSet = (arg: DatesSetArg) => {
    setPeriodTitle(capitalize(arg.view.title));
    setRange({ from: arg.start.toISOString(), to: arg.end.toISOString() });
  };

  return (
    <AppLayout
      title={isGrid ? windowTitle(gridStart, weeksCount) : periodTitle || 'Calendrier'}
      actions={
        <div className="flex items-center gap-2">
          {!isGrid && (
            <CalendarToolbar
              onPrev={() => calendar()?.prev()}
              onNext={() => calendar()?.next()}
              onToday={() => calendar()?.today()}
            />
          )}
          {isValideur && (
            <Button
              size="sm"
              aria-label="Créer une occupation"
              onClick={() => {
                const today = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
                openCreate(today, today);
              }}
            >
              <Plus aria-hidden />
            </Button>
          )}
        </div>
      }
      banner={
        <FilterBanner
          filters={filters}
          onChange={update}
          onReset={reset}
          environments={environments.data ?? []}
          types={types.data ?? []}
          isFetching={occupations.isFetching}
        />
      }
    >
      <Card className="flex flex-col gap-3 p-0">
        {occupations.isError && (
          <div
            role="alert"
            className="mx-5 mt-4 flex items-center gap-3 rounded-control bg-humanis/10 px-3 py-2 text-[13px] text-label"
          >
            <WarningDiamond className="size-4 text-humanis" aria-hidden />
            <span className="flex-1">
              Impossible de charger les occupations : {occupations.error.message}. L’API et MySQL
              sont-ils lancés ?
            </span>
            <Button variant="secondary" size="sm" onClick={() => void occupations.refetch()}>
              Réessayer
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 px-3 pt-3">
          <ViewSwitcher
            view={view}
            onChange={(next) => {
              update({ view: next });
            }}
          />
          {view === 'grid' && (
            <div className="ml-auto">
              <WeekNavigator
                weekStart={gridStart}
                onChange={(weekStart) => {
                  update({ weekStart });
                }}
              />
            </div>
          )}
        </div>
        <div className="px-2 pb-2">
          {view === 'grid' ? (
            <GridView
              environments={gridEnvironments}
              occupations={visible}
              weekStart={gridStart}
              weeksCount={weeksCount}
              onOccupationClick={setSelected}
              onEmptyCellClick={(envCode, weekStart) => {
                // Monday to Friday of the clicked week; demandeurs request instead.
                if (isValideur) openCreate(weekStart, addDays(weekStart, 4), envCode);
                else
                  toast('Pour réserver un environnement : « Mes demandes » → « Nouvelle demande »');
              }}
              highlight={jasper.highlight}
            />
          ) : (
            <CalendarView
              ref={calendarRef}
              occupations={visible}
              initialView={fullCalendarView(view)}
              onDatesSet={handleDatesSet}
              onOccupationClick={setSelected}
            />
          )}
        </div>
      </Card>
      <OccupationDetailsModal
        occupation={selected}
        onClose={() => {
          setSelected(null);
        }}
        canEdit={isValideur}
      />
      <OccupationCreateModal
        request={creating}
        onClose={() => {
          setCreating(null);
        }}
        onCreated={() => {
          if (creating?.actionId) dismissDraft(creating.actionId);
          setCreating(null);
        }}
      />
      <JasperHighlight calendarRef={calendarRef} />
      <JasperLauncher />
      <JasperPanel
        renderDraft={(block) => {
          const { actionId, occupationId, preview } = block;
          const draft = preview.reservation;
          // Update and cancel drafts go through PATCH /api/occupations/:id.
          const change: OccupationPatch | null =
            occupationId === null || preview.before === null
              ? null
              : block.draftKind === 'cancel'
                ? {
                    status: 'cancelled',
                    ...(preview.reason !== undefined && { reason: preview.reason }),
                  }
                : patchOfDraft(preview.before, preview.after);
          return (
            <AnimatePresence>
              {!block.dismissed && (
                <JasperDraftCard
                  kind={block.draftKind}
                  preview={block.preview}
                  onApply={
                    draft
                      ? () => {
                          applyReservation.mutate({ actionId, body: draft });
                        }
                      : block.draftKind === 'create'
                        ? () => {
                            // Opens the form: the user adds a requester or overrides overlaps.
                            setCreating({
                              actionId,
                              source: 'jasper',
                              initial: formOfDraft(preview.after),
                            });
                          }
                        : change && occupationId !== null
                          ? () => {
                              applyOccupation.mutate({ actionId, occupationId, change });
                            }
                          : undefined
                  }
                  applying={
                    (applyReservation.isPending &&
                      applyReservation.variables.actionId === actionId) ||
                    (applyOccupation.isPending && applyOccupation.variables.actionId === actionId)
                  }
                  onReject={() => {
                    dismissDraft(block.actionId);
                  }}
                />
              )}
            </AnimatePresence>
          );
        }}
      />
    </AppLayout>
  );
}
