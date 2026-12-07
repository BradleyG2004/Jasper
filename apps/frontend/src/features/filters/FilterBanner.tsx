import type { Environment, OccupationType } from '@eenv/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CodeMultiSelect } from './CodeMultiSelect';
import { activeFilterCount, type CalendarFilters } from './filterState';
import { envOptions, typeOptions } from './options';
import { FilterSheet } from './FilterSheet';
import { PeriodFilter } from './PeriodFilter';
import { SearchFilter } from './SearchFilter';

export interface FilterBannerProps {
  filters: CalendarFilters;
  onChange: (patch: Partial<CalendarFilters>) => void;
  onReset: () => void;
  environments: readonly Environment[];
  types: readonly OccupationType[];
  isFetching: boolean;
}

/** Fade the edges that hide overflowing content (horizontal scroll). */
function useEdgeFade() {
  // Callback ref kept in state: the effect re-binds if the element changes.
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    if (!element) return;
    const measure = () => {
      setEdges({
        left: element.scrollLeft > 1,
        right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      });
    };
    const observer = new ResizeObserver(measure); // also fires once on observe
    observer.observe(element);
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, [element]);
  const mask = `linear-gradient(to right, ${edges.left ? 'transparent' : '#000'}, #000 24px, #000 calc(100% - 24px), ${edges.right ? 'transparent' : '#000'})`;
  return { setElement, style: { maskImage: mask, WebkitMaskImage: mask } };
}

function Divider() {
  return <span className="h-5 w-px shrink-0 bg-separator" aria-hidden />;
}

function ResetButton({ visible, onReset }: { visible: boolean; onReset: () => void }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={{ duration: 0.18 }}
          className="shrink-0"
        >
          <Button variant="ghost" size="sm" onClick={onReset} className="text-brand-text">
            <RotateCcw />
            Réinitialiser
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Spinner({ visible }: { visible: boolean }) {
  return visible ? (
    <Loader2 className="size-4 shrink-0 animate-spin text-label-3" aria-label="Chargement" />
  ) : null;
}

/**
 * Filters as one 56 px row under the top bar, scrolling horizontally when it overflows;
 * below 900 px, a single "Filtres (n)" button opening a bottom sheet.
 */
export function FilterBanner({
  filters,
  onChange,
  onReset,
  environments,
  types,
  isFetching,
}: FilterBannerProps) {
  const { setElement: setScroller, style: fadeStyle } = useEdgeFade();
  const [sheetOpen, setSheetOpen] = useState(false);
  const count = activeFilterCount(filters);
  const setQuery = useCallback(
    (q: string) => {
      onChange({ q });
    },
    [onChange],
  );

  return (
    <div
      role="search"
      aria-label="Filtres du calendrier"
      className="vibrancy sticky top-14 z-20 h-14 shrink-0 border-b border-separator"
    >
      <div
        ref={setScroller}
        style={fadeStyle}
        className="hidden h-full items-center gap-3 overflow-x-auto px-5 [scrollbar-width:none] min-[900px]:flex [&::-webkit-scrollbar]:hidden"
      >
        <PeriodFilter
          period={filters.period}
          range={filters.range}
          onChange={(period, range) => {
            onChange({ period, range });
          }}
        />
        <Divider />
        <CodeMultiSelect
          label="Environnements"
          options={envOptions(environments)}
          selected={filters.envs}
          onChange={(envs) => {
            onChange({ envs });
          }}
        />
        <Divider />
        <CodeMultiSelect
          label="Types"
          display="label"
          options={typeOptions(types)}
          selected={filters.types}
          onChange={(typeCodes) => {
            onChange({ types: typeCodes });
          }}
        />
        <Divider />
        <SearchFilter value={filters.q} onChange={setQuery} />
        <span className="min-w-2 flex-1" />
        <Spinner visible={isFetching} />
        <ResetButton visible={count > 0} onReset={onReset} />
      </div>

      <div className="flex h-full items-center gap-3 px-4 min-[900px]:hidden">
        <Button
          variant="secondary"
          onClick={() => {
            setSheetOpen(true);
          }}
          aria-haspopup="dialog"
        >
          <SlidersHorizontal />
          {count > 0 ? `Filtres (${count})` : 'Filtres'}
        </Button>
        <span className="flex-1" />
        <Spinner visible={isFetching} />
        <ResetButton visible={count > 0} onReset={onReset} />
      </div>
      <FilterSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        filters={filters}
        onChange={onChange}
        onSearch={setQuery}
        onReset={onReset}
        environments={environments}
        types={types}
      />
    </div>
  );
}
