import { WarningDiamond } from 'pixelarticons/react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Form-level message: errors are announced to screen readers as soon as they appear; a
 * warning (not blocking) carries an icon so it is not read as a hint. */
export function FormAlert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'info' | 'warning';
  children: React.ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-control px-3 py-2 text-[13px]',
        tone === 'error' && 'bg-danger/12 text-danger',
        tone === 'info' && 'bg-brand-soft text-brand-text',
        tone === 'warning' && 'flex items-start gap-2 bg-pending/12 font-medium text-pending',
      )}
    >
      {tone === 'warning' && <WarningDiamond className="mt-0.5 size-4 shrink-0" aria-hidden />}
      {children}
    </div>
  );
}
