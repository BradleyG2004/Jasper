import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Form-level message: errors are announced to screen readers as soon as they appear. */
export function FormAlert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'info';
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-control px-3 py-2 text-[13px]',
        tone === 'error' ? 'bg-humanis/12 text-humanis' : 'bg-brand-soft text-brand-text',
      )}
    >
      {children}
    </div>
  );
}
