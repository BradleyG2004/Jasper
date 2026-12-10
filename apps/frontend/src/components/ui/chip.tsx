import { Check } from 'pixelarticons/react';
import { Toggle } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

type ChipProps = React.ComponentProps<typeof Toggle.Root>;

/** Toggleable filter chip (aria-pressed), iOS-style. */
function Chip({ className, children, ...props }: ChipProps) {
  return (
    <Toggle.Root
      data-slot="chip"
      className={cn(
        'group inline-flex h-7 select-none items-center gap-1 rounded-chip px-2.5 text-[13px] font-medium',
        'bg-fill text-label-2 outline-none transition-[background-color,color,transform] duration-150 ease-out',
        'hover:bg-fill-strong active:scale-[0.96] focus-visible:ring-4 focus-visible:ring-ring',
        'data-[state=on]:bg-selected data-[state=on]:text-selected-fg',
        className,
      )}
      {...props}
    >
      <Check className="hidden size-3.5 group-data-[state=on]:block" aria-hidden />
      {children}
    </Toggle.Root>
  );
}

export { Chip };
