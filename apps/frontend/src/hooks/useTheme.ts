import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'eenv-theme';

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

/** 'system' leaves the choice to prefers-color-scheme; otherwise forces `.light` / `.dark` on <html>. */
function applyPreference(preference: ThemePreference): void {
  const root = document.documentElement;
  root.classList.toggle('dark', preference === 'dark');
  root.classList.toggle('light', preference === 'light');
}

export function useTheme(): [ThemePreference, (preference: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);

  useEffect(() => {
    applyPreference(preference);
    try {
      if (preference === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Storage unavailable (private mode): the choice simply won't persist.
    }
  }, [preference]);

  return [preference, setPreference];
}
