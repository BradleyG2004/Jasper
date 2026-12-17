import { motion, useReducedMotion } from 'framer-motion';
import { useId } from 'react';
import { BLOB_VIEWBOX, generateBlobPath } from '@/components/decor/blobPath';
import { useStoredFlag } from '@/hooks/useStoredFlag';

/** localStorage flag of the « Fond animé » toggle (sidebar, Apparence). */
export const NEON_KEY = 'neon_background';

/**
 * Blobs across a 1440 × 900 canvas. Each morphs through shapes drawn with the same number
 * of lobes, so the paths share their commands and framer-motion can interpolate them.
 */
const BLOBS = [
  { x: -120, y: -160, size: 760, color: 'var(--mh-salmon)', opacity: 0.25, seeds: [2, 9, 17] },
  { x: 900, y: 380, size: 680, color: 'var(--mh-red)', opacity: 0.15, seeds: [4, 12, 21] },
  { x: 1020, y: -220, size: 520, color: 'var(--mh-salmon)', opacity: 0.22, seeds: [6, 14, 27] },
  { x: 120, y: 520, size: 460, color: 'var(--mh-red)', opacity: 0.12, seeds: [8, 19, 33] },
].map((blob, i) => {
  const shapes = blob.seeds.map((seed) => generateBlobPath(seed, 7, 0.3));
  // Back to the first shape, so the loop does not jump.
  return {
    ...blob,
    shapes: [...shapes, shapes[0] ?? ''],
    duration: 22 + i * 5,
    beatDelay: i * 1.8,
  };
});

/** One slow « heartbeat »: the glow swells then fades, in seconds. */
const BEAT_S = 7;

/**
 * Background of every page: large blurred brand blobs, red and salmon, that slowly beat (their
 * glow swells and fades, out of step) and morph. Fixed behind everything, ignores the mouse.
 * Reduced motion stops the morphing only: the beat is a fade, nothing moves. « Fond animé »
 * off removes the whole thing.
 */
export function NeonBackground() {
  const [enabled] = useStoredFlag(NEON_KEY, true);
  const still = useReducedMotion() ?? false;
  const blur = `${useId()}-blur`;
  if (!enabled) return null;
  return (
    <svg
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 size-full"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <filter id={blur} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>
      {BLOBS.map(({ x, y, size, color, opacity, shapes, duration, beatDelay }) => (
        <svg
          key={shapes[0]}
          x={x}
          y={y}
          width={size}
          height={size}
          viewBox={`0 0 ${BLOB_VIEWBOX} ${BLOB_VIEWBOX}`}
          overflow="visible"
        >
          <motion.path
            d={shapes[0]}
            fill={color}
            opacity={opacity}
            filter={`url(#${blur})`}
            animate={{
              opacity: [opacity * 0.4, opacity * 1.8, opacity * 0.4],
              ...(still ? {} : { d: shapes }),
            }}
            transition={{
              d: { duration, ease: 'easeInOut', repeat: Infinity },
              opacity: { duration: BEAT_S, ease: 'easeInOut', repeat: Infinity, delay: beatDelay },
            }}
          />
        </svg>
      ))}
    </svg>
  );
}
