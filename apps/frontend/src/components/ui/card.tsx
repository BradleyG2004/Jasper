import type * as React from 'react';
import { cn } from '@/lib/utils';

/** White r16 surface with a very soft shadow (hairline ring keeps it visible in dark mode). */
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('rounded-card bg-surface p-5 shadow-soft ring-1 ring-separator', className)}
      {...props}
    />
  );
}

export { Card };
