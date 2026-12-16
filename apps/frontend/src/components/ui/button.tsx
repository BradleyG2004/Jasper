import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control',
    'text-[13px] font-medium outline-none transition-[background-color,color,transform] duration-150 ease-out',
    'active:scale-[0.97] focus-visible:ring-4 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-brand text-brand-fg shadow-soft hover:bg-brand-hover',
        secondary: 'bg-brand-soft text-brand-text hover:brightness-[0.97]',
        ghost: 'text-label hover:bg-fill',
        destructive: 'bg-danger text-danger-fg shadow-soft hover:brightness-90',
      },
      size: {
        sm: 'h-7 px-2.5',
        md: 'h-8 px-3.5',
        icon: 'size-8',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
