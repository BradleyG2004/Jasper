import type { ComponentType, SVGProps } from 'react';
import type * as React from 'react';
import { Blob } from '@/components/decor/Blob';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: React.ReactNode;
  /** Blob shape: vary it between pages. */
  seed?: number;
  className?: string;
}

/** "Nothing here" message: the icon sits on a soft salmon blob. */
export function EmptyState({ icon: Icon, children, seed = 1, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 p-8 text-center', className)}>
      <div className="relative grid size-16 place-items-center">
        <Blob size={64} seed={seed} className="absolute inset-0 opacity-40" />
        <Icon className="relative size-6 text-brand-text" aria-hidden />
      </div>
      <p className="text-[13px] text-label-2">{children}</p>
    </div>
  );
}
