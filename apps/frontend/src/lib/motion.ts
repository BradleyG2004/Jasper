import type { Transition } from 'framer-motion';

/** iOS-like spring used for modals, popovers and segmented thumbs (settles in < 300 ms). */
export const spring: Transition = { type: 'spring', stiffness: 400, damping: 30 };

/** Short fade for backdrops. */
export const fade: Transition = { duration: 0.2, ease: [0.25, 0.1, 0.25, 1] };
