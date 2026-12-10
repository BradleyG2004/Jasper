import { Close, Search } from 'pixelarticons/react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const DEBOUNCE_MS = 250;

interface SearchFilterProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** Free-text search, debounced 250 ms; follows external resets of `value`. */
export function SearchFilter({ value, onChange, className }: SearchFilterProps) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // External change (Reset, URL): adopt it (React's "adjust state on prop change" pattern).
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }

  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => {
      onChange(text);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value, onChange]);

  return (
    <label
      className={cn(
        'relative flex h-7 w-[200px] shrink-0 items-center rounded-chip bg-fill ring-1 ring-separator ring-inset focus-within:ring-4 focus-within:ring-ring',
        className,
      )}
    >
      <Search className="pointer-events-none absolute left-2 size-3.5 text-label-2" aria-hidden />
      <input
        type="search"
        value={text}
        maxLength={100}
        onChange={(event) => {
          setText(event.target.value);
        }}
        placeholder="Rechercher titre, description, demandeur…"
        aria-label="Rechercher dans les occupations"
        className="h-full w-full min-w-0 bg-transparent pr-6 pl-7 text-[13px] text-label outline-none placeholder:text-label-3 [&::-webkit-search-cancel-button]:hidden"
      />
      {text !== '' && (
        <button
          type="button"
          onClick={() => {
            setText('');
          }}
          aria-label="Effacer la recherche"
          className="absolute right-1.5 text-label-3 hover:text-label"
        >
          <Close className="size-3.5" />
        </button>
      )}
    </label>
  );
}
