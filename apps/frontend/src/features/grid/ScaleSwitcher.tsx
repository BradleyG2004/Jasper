import { SegmentedControl, type SegmentOption } from '@/components/ui/segmented-control';
import { GRID_SCALES, SCALE_LABELS, type GridScale } from './lib/scales';

const OPTIONS: readonly SegmentOption<GridScale>[] = GRID_SCALES.map((value) => ({
  value,
  label: SCALE_LABELS[value],
}));

interface ScaleSwitcherProps {
  scale: GridScale;
  onChange: (scale: GridScale) => void;
}

/**
 * Semaine | Mois | Trimestre | Semestre | Année, next to the view switcher, grid only. The
 * choice lives in the URL (?scale=) and is remembered in localStorage (grid_scale).
 */
export function ScaleSwitcher({ scale, onChange }: ScaleSwitcherProps) {
  return (
    <SegmentedControl
      aria-label="Échelle de la grille"
      value={scale}
      options={OPTIONS}
      onValueChange={onChange}
    />
  );
}
