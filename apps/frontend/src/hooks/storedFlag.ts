/** `'1'` / `'0'` in localStorage; anything else (or nothing) is the fallback. */
export function parseFlag(raw: string | null, fallback: boolean): boolean {
  if (raw === '1') return true;
  if (raw === '0') return false;
  return fallback;
}
