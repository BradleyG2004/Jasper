import type { DatesSetArg, EventClickArg, EventContentArg, EventInput } from '@fullcalendar/core';
import frLocale from '@fullcalendar/core/locales/fr';
import dayGridPlugin from '@fullcalendar/daygrid';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import type { Occupation } from '@eenv/shared';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type * as React from 'react';
import '@/styles/fullcalendar.css';
import type { CalendarViewType } from '@/features/filters/calendarView';

interface CalendarViewProps {
  ref: RefObject<FullCalendar | null>;
  occupations: readonly Occupation[];
  initialView: CalendarViewType;
  onDatesSet: (arg: DatesSetArg) => void;
  onOccupationClick: (occupation: Occupation) => void;
}

const PLUGINS = [dayGridPlugin, timeGridPlugin];

function toEvent(o: Occupation): EventInput {
  return {
    id: o.id,
    title: o.title,
    // All-day bounds are UTC midnights: pass bare dates so no timezone shift can occur.
    start: o.allDay ? o.startAt.slice(0, 10) : o.startAt,
    end: o.allDay ? o.endAt.slice(0, 10) : o.endAt,
    allDay: o.allDay,
    // The tinted pill is drawn by renderPill from --pill; FullCalendar's own fill stays off.
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    extendedProps: { envCode: o.environment.code, color: o.type.colorHex },
  };
}

function renderPill(arg: EventContentArg) {
  const envCode = String(arg.event.extendedProps.envCode);
  // CSS custom properties are not part of React's CSSProperties type.
  const style = { '--pill': String(arg.event.extendedProps.color) } as React.CSSProperties;
  return (
    <div className="eenv-pill" style={style} title={`${envCode} · ${arg.event.title}`}>
      <span className="eenv-pill-env">{envCode}</span>
      <span className="truncate">{arg.event.title}</span>
    </div>
  );
}

/** FullCalendar dressed as macOS Calendar.app; toolbar is external (CalendarToolbar). */
export function CalendarView({
  ref,
  occupations,
  initialView,
  onDatesSet,
  onOccupationClick,
}: CalendarViewProps) {
  const events = useMemo(() => occupations.map(toEvent), [occupations]);
  const byId = useMemo(() => new Map(occupations.map((o) => [o.id, o])), [occupations]);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // FullCalendar only re-measures on window resize; follow the container instead
  // (sidebar, scrollbar or filter rows changing the available width).
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new ResizeObserver(() => ref.current?.getApi().updateSize());
    observer.observe(wrapper);
    return () => {
      observer.disconnect();
    };
  }, [ref]);

  const handleClick = (arg: EventClickArg) => {
    const occupation = byId.get(arg.event.id);
    if (occupation) onOccupationClick(occupation);
  };

  return (
    <div ref={wrapperRef} className="eenv-calendar">
      <FullCalendar
        ref={ref}
        plugins={PLUGINS}
        initialView={initialView}
        locale={frLocale}
        headerToolbar={false}
        height="auto"
        fixedWeekCount={false}
        dayMaxEvents={4}
        eventDisplay="block"
        nowIndicator
        slotMinTime="07:00:00"
        slotMaxTime="20:00:00"
        allDayText="Journée"
        events={events}
        eventContent={renderPill}
        eventClick={handleClick}
        datesSet={onDatesSet}
      />
    </div>
  );
}
