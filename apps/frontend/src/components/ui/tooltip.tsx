import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type * as React from 'react';

const TooltipProvider = TooltipPrimitive.Provider;

interface TooltipProps {
  label: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: React.ReactElement;
}

/** Compact macOS-style tooltip. Requires a <TooltipProvider> ancestor. */
function Tooltip({ label, side = 'bottom', children }: TooltipProps) {
  return (
    <TooltipPrimitive.Root delayDuration={400}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="vibrancy z-50 rounded-chip px-2 py-1 text-xs text-label shadow-float ring-1 ring-separator"
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export { Tooltip, TooltipProvider };
