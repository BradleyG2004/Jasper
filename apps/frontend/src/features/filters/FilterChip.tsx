import type * as React from 'react';
import { Chip } from '@/components/ui/chip';
import { cn } from '@/lib/utils';

type FilterChipProps = React.ComponentProps<typeof Chip> & {
  /** Occupation type colour, shown as a dot before the label. */
  color?: string;
};

/** Banner chip: MH navy when selected, bordered fill otherwise, 0.95 press scale (120 ms). */
export function FilterChip({ color, className, children, ...props }: FilterChipProps) {
  return (
    <Chip
      className={cn(
        'shrink-0 ring-1 ring-separator ring-inset duration-[120ms] active:scale-95 data-[state=on]:ring-transparent',
        className,
      )}
      {...props}
    >
      {color !== undefined && (
        <span
          className="size-2 shrink-0 rounded-full ring-1 ring-white/40"
          style={{ backgroundColor: color }}
          aria-hidden
        />
      )}
      {children}
    </Chip>
  );
}
