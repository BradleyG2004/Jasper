import { useSyncExternalStore } from 'react';

/** 12 weeks by default, 6 below 900 px (horizontal scroll stays available). */
const NARROW_QUERY = '(max-width: 899px)';

function subscribe(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

export function useWeeksCount(): number {
  const narrow = useSyncExternalStore(subscribe, () => window.matchMedia(NARROW_QUERY).matches);
  return narrow ? 6 : 12;
}
