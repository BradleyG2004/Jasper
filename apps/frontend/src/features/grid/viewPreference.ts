import { isViewMode, type ViewMode } from '@/features/filters/filterState';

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
