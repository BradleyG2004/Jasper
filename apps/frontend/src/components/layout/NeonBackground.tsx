import { useId } from 'react';
import { useStoredFlag } from '@/hooks/useStoredFlag';

/** localStorage flag of the « Fond animé » toggle (sidebar, Apparence). */
export const NEON_KEY = 'neon_background';

/** Swooping curves across a 1440 × 900 canvas. */
const CURVES = [
  { d: 'M-80 700 C240 520 420 820 760 600 S1240 300 1540 420', duration: 9, delay: 0 },
  { d: 'M-80 250 C260 110 520 420 820 300 S1280 80 1540 210', duration: 11, delay: -4 },
  { d: 'M-80 530 C300 650 560 360 900 480 S1300 730 1540 610', duration: 8, delay: -2 },
  { d: 'M210 -60 C380 200 170 430 430 630 S650 980 560 980', duration: 12, delay: -7 },
  { d: 'M1250 -60 C1070 230 1330 450 1080 670 S900 960 1010 980', duration: 10, delay: -5 },
];

/**
 * Background of every page: blurred neon tubes in Malakoff red, each crossed by a travelling
 * spark. Fixed behind everything, ignores the mouse; the sparks stop when the user asks for
 * reduced motion, and the whole thing goes when « Fond animé » is off.
 */
export function NeonBackground() {
  const [enabled] = useStoredFlag(NEON_KEY, true);
  const id = useId();
  if (!enabled) return null;
  const halo = `${id}-halo`;
  const glow = `${id}-glow`;
  return (
    <svg
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 size-full"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <defs>
        <filter id={halo} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>
      {CURVES.map(({ d, duration, delay }) => {
        const timing = { animationDuration: `${duration}s`, animationDelay: `${delay}s` };
        // The white core runs 3 % of the path ahead: it sits inside the red spark.
        const coreTiming = { ...timing, animationDelay: `${delay - duration * 0.03}s` };
        return (
          <g key={d} strokeLinecap="round">
            <path
              d={d}
              stroke="var(--brand)"
              strokeWidth={16}
              opacity={0.14}
              filter={`url(#${halo})`}
            />
            <path
              d={d}
              stroke="var(--brand)"
              strokeWidth={2}
              opacity={0.5}
              filter={`url(#${glow})`}
            />
            {/* Light cast around the spark as it travels. */}
            <path
              d={d}
              pathLength={1}
              stroke="var(--mh-corail-light)"
              strokeWidth={26}
              strokeDasharray="0.1 0.9"
              opacity={0.55}
              filter={`url(#${halo})`}
              className="animate-neon-run motion-reduce:hidden"
              style={timing}
            />
            <path
              d={d}
              pathLength={1}
              stroke="var(--mh-corail-light)"
              strokeWidth={7}
              strokeDasharray="0.1 0.9"
              filter={`url(#${glow})`}
              className="animate-neon-run motion-reduce:hidden"
              style={timing}
            />
            <path
              d={d}
              pathLength={1}
              stroke="#fff"
              strokeWidth={1.5}
              strokeDasharray="0.06 0.94"
              opacity={0.85}
              className="animate-neon-run motion-reduce:hidden"
              style={coreTiming}
            />
          </g>
        );
      })}
    </svg>
  );
}
