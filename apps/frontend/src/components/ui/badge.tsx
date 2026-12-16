import { cva, type VariantProps } from 'class-variance-authority';
import { WarningDiamond } from 'pixelarticons/react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      variant: {
        neutral: 'bg-fill text-label-2',
        brand: 'bg-brand-soft text-brand-text',
        danger: 'bg-danger/12 text-danger',
        pending: 'bg-pending/12 text-pending',
        approved: 'bg-approved/12 text-approved',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

/** Static tag (environment, application, type...). Danger always carries its icon: red alone means brand. */
function Badge({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props}>
      {variant === 'danger' && <WarningDiamond className="size-3" aria-hidden />}
      {children}
    </span>
  );
}

export { Badge, badgeVariants };
