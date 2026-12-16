import { isViewMode, type ViewMode } from '@/features/filters/filterState';
import { isGridScale, type GridScale } from './lib/scales';

const STORAGE_KEY = 'eenv-view';

/** Last view chosen in this browser, if storage is available. */
export function readStoredView(): ViewMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isViewMode(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeView(view: ViewMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, view);
  } catch {
    // Private mode or blocked storage: the URL still carries the view.
  }
}

const SCALE_KEY = 'grid_scale';

/** Last grid scale chosen in this browser, if storage is available. */
export function readStoredScale(): GridScale | null {
  try {
    const value = localStorage.getItem(SCALE_KEY);
    return isGridScale(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeScale(scale: GridScale): void {
  try {
    localStorage.setItem(SCALE_KEY, scale);
  } catch {
    // Private mode or blocked storage: the URL still carries the scale.
  }
}
