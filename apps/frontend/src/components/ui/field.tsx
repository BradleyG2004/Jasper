import type * as React from 'react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

const controlClass =
  'w-full rounded-control bg-fill px-3 text-[13px] text-label ring-1 ring-separator ring-inset outline-none placeholder:text-label-3 focus:ring-4 focus:ring-ring aria-invalid:ring-humanis';

interface FieldProps {
  label: string;
  error?: string | undefined;
  hint?: React.ReactNode;
  /** Receives the control's id and ARIA wiring. */
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby'?: string;
  }) => React.ReactNode;
}

/** Label + control + error message, wired for screen readers. */
function Field({ label, error, hint, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const hasMessage = error !== undefined || hint !== undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-label">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error !== undefined,
        ...(hasMessage && { 'aria-describedby': messageId }),
      })}
      {hasMessage && (
        <div id={messageId} className={cn('text-xs', error ? 'text-humanis' : 'text-label-2')}>
          {error ?? hint}
        </div>
      )}
    </div>
  );
}

function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn(controlClass, 'h-9', className)} {...props} />;
}

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClass, 'min-h-24 py-2', className)} {...props} />;
}

function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn(controlClass, 'h-9', className)} {...props} />;
}

export { Field, Input, Select, Textarea };
