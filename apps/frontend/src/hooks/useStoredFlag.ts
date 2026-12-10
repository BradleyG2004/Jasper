import { useCallback, useSyncExternalStore } from 'react';
import { parseFlag } from './storedFlag';

const CHANGE = 'eenv-flag-change';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange); // other tabs
  window.addEventListener(CHANGE, onChange); // this tab
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

/** A boolean kept in localStorage and shared live by every component that reads it. */
export function useStoredFlag(key: string, fallback: boolean): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribe, () => {
    try {
      return parseFlag(localStorage.getItem(key), fallback);
    } catch {
      return fallback; // storage blocked (private mode): the default, and changes don't stick
    }
  });
  const set = useCallback(
    (next: boolean) => {
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        return;
      }
      window.dispatchEvent(new Event(CHANGE));
    },
    [key],
  );
  return [value, set];
}
