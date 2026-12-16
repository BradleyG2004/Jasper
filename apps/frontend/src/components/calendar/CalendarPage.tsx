import type { DatesSetArg } from '@fullcalendar/core';
import type FullCalendar from '@fullcalendar/react';
import type { Occupation, ReservationDraftBody } from '@eenv/shared';
import { PROD_ENV_CODE, type OccupationPatch } from '@eenv/shared/reservations';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { Plus, Printer, WarningDiamond } from 'pixelarticons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/toast';
import { FilterBanner } from '@/features/filters/FilterBanner';
import { gridScaleOf, matchesQuery } from '@/features/filters/filterState';
import { applyCalendarView, fullCalendarView } from '@/features/filters/calendarView';
import { usesGridWindow } from '@/features/filters/filterState';
import { useFilterState } from '@/features/filters/useFilterState';
import { GridView } from '@/features/grid/GridView';
import { ListView } from '@/features/grid/ListView';
import { ViewSwitcher } from '@/features/grid/ViewSwitcher';
import { addPeriods, DEFAULT_COLUMNS, startOfPeriod } from '@/features/grid/lib/scales';
import { addDays, todayDay, toDayNumber, windowTitle } from '@/features/grid/lib/weeks';
import { PeriodNavigator } from '@/features/grid/PeriodNavigator';
import { ScaleSwitcher } from '@/features/grid/ScaleSwitcher';
import { useWeeksCount } from '@/features/grid/useWeeksCount';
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
  useReleases,
  useVacations,
  useOccupationTypes,
  type VisibleRange,
} from '@/hooks/useCalendarData';
import { api } from '@/lib/api';
import { capitalize, formatDay } from '@/lib/format';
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
      toast(saved.status === 'cancelled' ? 'Campagne annulée' : 'Campagne modifiée');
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
  /** Blank campaign on `envCode` (first bookable environment by default), `start` to `end`. */
  const openCreate = (start: string, end: string, envCode?: string) => {
    const typeCode = types.data?.some((t) => t.code === DEFAULT_TYPE)
      ? DEFAULT_TYPE
      : (types.data?.[0]?.code ?? '');
    setCreating({
      source: 'ui',
      initial: {
        envCode:
          envCode ??
          environments.data?.find((e) => e.isActive && e.code !== PROD_ENV_CODE)?.code ??
          '',
        typeCode,
        startDate: start,
        endDate: end,
        title: '',
        description: '',
        requesterUpn: '',
      },
    });
  };
  const isGrid = usesGridWindow(filters.view);
  // The list always works by weeks; the grid by its chosen scale.
  const scale = gridScaleOf(filters);
  const gridStart = startOfPeriod(filters.start, scale);
  const weeksCount = useWeeksCount();
  const columnsCount = scale === 'week' ? weeksCount : DEFAULT_COLUMNS[scale];
  const gridEnd = addPeriods(gridStart, scale, columnsCount);
  const gridRange = useMemo<VisibleRange>(
    () => ({ from: dayStartIso(gridStart), to: dayStartIso(gridEnd) }),
    [gridStart, gridEnd],
  );
  const gridEnvironments = useMemo(() => {
    // Deactivated environments leave the planning; their campaigns stay in the history.
    // PROD is not a row: its go-lives (MEP) are drawn across the grid instead.
    const all = (environments.data ?? []).filter((e) => e.isActive && e.code !== PROD_ENV_CODE);
    return filters.envs.length === 0 ? all : all.filter((e) => filters.envs.includes(e.code));
  }, [environments.data, filters.envs]);
  const occupations = useOccupations(isGrid ? gridRange : range, filters.envs, filters.types);
  const vacations = useVacations({ from: gridStart, to: addDays(gridEnd, -1) });
  const releases = useReleases();
  const visible = useMemo(() => {
    const active = new Set(environments.data?.filter((e) => e.isActive).map((e) => e.code));
    return (occupations.data ?? []).filter(
      (o) => active.has(o.environment.code) && matchesQuery(o, filters.q),
    );
  }, [environments.data, occupations.data, filters.q]);

  // Month <-> week while FullCalendar stays mounted (an external widget, hence an effect).
  // Deferred to a microtask: changeView flushes React synchronously, not allowed in a commit.
  const { view } = filters;
  useEffect(() => {
    if (usesGridWindow(view)) return;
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

  const printTitle = isGrid
    ? windowTitle(gridStart, toDayNumber(gridEnd) - toDayNumber(gridStart))
    : periodTitle;

  const handleDatesSet = (arg: DatesSetArg) => {
    setPeriodTitle(capitalize(arg.view.title));
    setRange({ from: arg.start.toISOString(), to: arg.end.toISOString() });
  };

  return (
    <AppLayout
      title="Calendrier"
      actions={
        <div className="flex items-center gap-2">
          {isValideur && (
            <Button
              size="sm"
              aria-label="Créer une campagne"
              onClick={() => {
                const today = todayDay();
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
            className="mx-5 mt-4 flex items-center gap-3 rounded-control bg-danger/10 px-3 py-2 text-[13px] text-label"
          >
            <WarningDiamond className="size-4 text-danger" aria-hidden />
            <span className="flex-1">
              Impossible de charger les campagnes : {occupations.error.message}. L’API et MySQL
              sont-ils lancés ?
            </span>
            <Button variant="secondary" size="sm" onClick={() => void occupations.refetch()}>
              Réessayer
            </Button>
          </div>
        )}
        <header className="hidden px-1 print:block">
          <h1 className="text-[16px] font-semibold">État des environnements · {printTitle}</h1>
          <p className="text-[11px] text-label-2">
            {filters.envs.length > 0 ? `Environnements : ${filters.envs.join(', ')} · ` : ''}
            {filters.types.length > 0 ? `Types : ${filters.types.join(', ')} · ` : ''}
            Exporté le {formatDay(todayDay())}
          </p>
        </header>
        <div className="flex flex-wrap items-center gap-3 px-3 pt-3 print:hidden">
          <ViewSwitcher
            view={view}
            onChange={(next) => {
              update({ view: next });
            }}
          />
          {view === 'grid' && (
            <ScaleSwitcher
              scale={filters.scale}
              onChange={(next) => {
                update({ scale: next, start: startOfPeriod(filters.start, next) });
              }}
            />
          )}
          {!isGrid && (
            <CalendarToolbar
              title={periodTitle}
              onPrev={() => calendar()?.prev()}
              onNext={() => calendar()?.next()}
              onToday={() => calendar()?.today()}
            />
          )}
          <Button
            variant="ghost"
            size="sm"
            title="Ouvre l’impression : choisir « Enregistrer au format PDF »"
            onClick={() => {
              window.print();
            }}
          >
            <Printer aria-hidden /> PDF
          </Button>
          {usesGridWindow(view) && (
            <div className="flex flex-wrap items-center gap-2">
              <h2 aria-live="polite" className="text-[15px] font-semibold text-label">
                {windowTitle(gridStart, toDayNumber(gridEnd) - toDayNumber(gridStart))}
              </h2>
              <PeriodNavigator
                scale={scale}
                start={gridStart}
                onChange={(start) => {
                  update({ start });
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
              vacations={vacations.data}
              releases={releases.data}
              scale={scale}
              start={gridStart}
              columnsCount={columnsCount}
              onOccupationClick={setSelected}
              onEmptyCellClick={(envCode, columnStart) => {
                // 5 days from the start of the clicked column (Monday to Friday by weeks);
                // demandeurs request instead.
                if (isValideur) openCreate(columnStart, addDays(columnStart, 4), envCode);
                else
                  toast('Pour demander un environnement : « Mes demandes » → « Nouvelle demande »');
              }}
              highlight={jasper.highlight}
            />
          ) : view === 'list' ? (
            <ListView occupations={visible} onOccupationClick={setSelected} />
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
      <div className="contents print:hidden">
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
      </div>
    </AppLayout>
  );
}
