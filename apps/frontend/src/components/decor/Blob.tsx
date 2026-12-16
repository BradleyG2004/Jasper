import { useMemo } from 'react';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { BLOB_VIEWBOX, generateBlobPath } from './blobPath';

interface BlobProps extends Omit<React.ComponentProps<'svg'>, 'color' | 'points'> {
  /** Width and height, in px. */
  size: number;
  /** Any CSS colour; the brand salmon by default. */
  color?: string;
  /** Same seed, same shape. */
  seed?: number;
  /** Number of bumps around the outline. */
  lobes?: number;
  variance?: number;
}

/**
 * Organic brand shape, for decoration only (empty states, auth pages). Never on the
 * calendar, compact cards or forms: it would cost information density.
 */
export function Blob({
  size,
  color = 'var(--mh-salmon)',
  seed = 1,
  lobes = 6,
  variance = 0.25,
  className,
  ...props
}: BlobProps) {
  const d = useMemo(() => generateBlobPath(seed, lobes, variance), [seed, lobes, variance]);
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox={`0 0 ${BLOB_VIEWBOX} ${BLOB_VIEWBOX}`}
      className={cn('pointer-events-none', className)}
      {...props}
    >
      <path d={d} fill={color} />
    </svg>
  );
}
