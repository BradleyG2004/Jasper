import { useAnimate } from 'framer-motion';
import { useEffect } from 'react';

const PULSE = { duration: 1.2, ease: 'easeInOut' } as const;

/**
 * Jasper highlight in the grid: each new `nonce` plays 2 scale cycles (1 → 1.08 → 1,
 * 1.2 s in all) with an MH magenta outline. Reduced motion keeps only the outline.
 * Returns the ref to put on the animated element.
 */
export function usePulse<T extends HTMLElement>(nonce: number | undefined) {
  const [scope, animate] = useAnimate<T>();
  useEffect(() => {
    const element = scope.current;
    if (nonce === undefined || !(element instanceof HTMLElement)) return;
    const magenta = getComputedStyle(element).getPropertyValue('--humanis').trim() || '#d81e88';
    const outline = ['rgba(0,0,0,0)', magenta, magenta, magenta, 'rgba(0,0,0,0)'];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const controls = animate(
      element,
      reduced ? { outlineColor: outline } : { scale: [1, 1.08, 1, 1.08, 1], outlineColor: outline },
      PULSE,
    );
    return () => {
      controls.stop();
    };
  }, [nonce, animate, scope]);
  return scope;
}
