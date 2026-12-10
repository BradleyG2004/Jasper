import { ChevronDown } from 'pixelarticons/react';
import { useState } from 'react';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { FilterChip } from './FilterChip';

export interface CodeOption {
  code: string;
  label: string;
  color?: string;
  group?: string;
}

interface CodeMultiSelectProps {
  label: string;
  options: readonly CodeOption[];
  selected: readonly string[];
  onChange: (codes: string[]) => void;
  /** Selected chips shown inline before collapsing into "+N". */
  maxVisible?: number;
  /** Text of each chip: the code (envs) or the label (types). */
  display?: 'code' | 'label';
}

function groupsOf(options: readonly CodeOption[]): [string | undefined, CodeOption[]][] {
  const groups = new Map<string | undefined, CodeOption[]>();
  for (const option of options)
    groups.set(option.group, [...(groups.get(option.group) ?? []), option]);
  return [...groups];
}

/**
 * Compact multi-select: a trigger opening the full list, the selected codes as removable
 * chips, and "+N" when more than `maxVisible` are selected. Nothing selected = all.
 */
export function CodeMultiSelect({
  label,
  options,
  selected,
  onChange,
  maxVisible = 6,
  display = 'code',
}: CodeMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const byCode = new Map(options.map((o) => [o.code, o]));
  const chosen = selected.flatMap((code) => byCode.get(code) ?? []);
  const visible = chosen.slice(0, maxVisible);
  const hidden = chosen.length - visible.length;

  const toggle = (code: string, pressed: boolean) => {
    onChange(pressed ? [...selected, code] : selected.filter((c) => c !== code));
  };
  const text = (option: CodeOption) => (display === 'code' ? option.code : option.label);
  const openList = () => {
    setOpen(true);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div role="group" aria-label={label} className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={openList}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1 rounded-chip px-2.5 text-[13px] font-medium text-label',
              'outline-none hover:bg-fill focus-visible:ring-4 focus-visible:ring-ring',
            )}
          >
            {label}
            {chosen.length === 0 && <span className="text-label-3">· tous</span>}
            <ChevronDown className="size-3.5 text-label-2" aria-hidden />
          </button>
          {visible.map((option) => (
            <FilterChip
              key={option.code}
              pressed
              onPressedChange={(pressed) => {
                toggle(option.code, pressed);
              }}
              title={`Retirer ${option.label}`}
              {...(option.color !== undefined && { color: option.color })}
            >
              {text(option)}
            </FilterChip>
          ))}
          {hidden > 0 && (
            <button
              type="button"
              onClick={openList}
              aria-label={`${hidden} autres sélectionnés, voir la liste`}
              className="h-7 shrink-0 rounded-chip bg-selected px-2 text-[13px] font-semibold text-selected-fg outline-none focus-visible:ring-4 focus-visible:ring-ring"
            >
              +{hidden}
            </button>
          )}
        </div>
      </PopoverAnchor>

      <PopoverContent className="w-[min(440px,calc(100vw-2rem))]">
        <CodeChipList
          label={label}
          options={options}
          selected={selected}
          onChange={onChange}
          display={display}
        />
      </PopoverContent>
    </Popover>
  );
}

interface CodeChipListProps {
  label: string;
  options: readonly CodeOption[];
  selected: readonly string[];
  onChange: (codes: string[]) => void;
  display?: 'code' | 'label';
}

/** Every option as a toggle chip, grouped (env families), with "Tout afficher". */
export function CodeChipList({
  label,
  options,
  selected,
  onChange,
  display = 'code',
}: CodeChipListProps) {
  const toggle = (code: string, pressed: boolean) => {
    onChange(pressed ? [...selected, code] : selected.filter((c) => c !== code));
  };
  return (
    <div className="flex flex-col gap-3">
      {groupsOf(options).map(([group, items]) => (
        <div key={group ?? 'all'} role="group" aria-label={group ?? label}>
          {group !== undefined && (
            <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-label-3 uppercase">
              {group}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {items.map((option) => (
              <FilterChip
                key={option.code}
                pressed={selected.includes(option.code)}
                onPressedChange={(pressed) => {
                  toggle(option.code, pressed);
                }}
                title={option.label}
                {...(option.color !== undefined && { color: option.color })}
              >
                {display === 'code' ? option.code : option.label}
              </FilterChip>
            ))}
          </div>
        </div>
      ))}
      {selected.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onChange([]);
          }}
          className="self-end text-[13px] font-medium text-brand-text hover:underline"
        >
          Tout afficher
        </button>
      )}
    </div>
  );
}
