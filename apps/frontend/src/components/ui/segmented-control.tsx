import { motion } from 'framer-motion';
import { ToggleGroup } from 'radix-ui';
import { useId } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  'aria-label': string;
  className?: string;
}

/** iOS segmented control: single selection, sliding thumb animated with a spring. */
function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  ...aria
}: SegmentedControlProps<T>) {
  const thumbId = useId();

  const handleChange = (next: string) => {
    // Radix emits '' when the active item is clicked again: keep the current value.
    const option = options.find((o) => o.value === next);
    if (option) onValueChange(option.value);
  };

  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={handleChange}
      className={cn('inline-flex rounded-control bg-fill p-0.5', className)}
      {...aria}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className={cn(
            'relative isolate h-7 min-w-16 rounded-[8px] px-3 text-[13px] font-medium text-label',
            'outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          {value === option.value && (
            <motion.span
              layoutId={thumbId}
              transition={spring}
              className="absolute inset-0 -z-10 rounded-[8px] bg-segment-thumb shadow-thumb"
            />
          )}
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export { SegmentedControl };
