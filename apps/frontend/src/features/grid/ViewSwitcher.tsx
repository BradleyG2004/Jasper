import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import type { ViewMode } from '@/features/filters/filterState';

const OPTIONS: readonly SegmentOption<ViewMode>[] = [
  { value: 'grid', label: 'Grille' },
  { value: 'list', label: 'Liste' },
  { value: 'month', label: 'Mois' },
  { value: 'week', label: 'Semaine' },
];

interface ViewSwitcherProps {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
}

/**
 * Grille | Liste | Mois | Semaine, at the top of the calendar area. The choice lives in the URL
 * (?view=) and is remembered in localStorage by useFilterState.
 */
export function ViewSwitcher({ view, onChange }: ViewSwitcherProps) {
  return (
    <SegmentedControl
      aria-label="Vue du planning"
      value={view}
      options={OPTIONS}
      onValueChange={onChange}
    />
  );
}
