import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'pixelarticons/react';
import { spring } from '@/lib/motion';
import { useJasper } from './jasperStore';

/** Floating pill, bottom-right of the calendar area; hidden while the panel is open. */
export function JasperLauncher() {
  const { state, open } = useJasper();
  return (
    <AnimatePresence>
      {!state.isOpen && (
        <motion.button
          type="button"
          onClick={open}
          aria-label="Ouvrir Jasper, l’assistant"
          className="fixed right-6 bottom-6 z-30 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-4 text-[14px] font-semibold text-brand-fg shadow-float outline-none hover:bg-brand-hover focus-visible:ring-4 focus-visible:ring-ring"
          initial={{ opacity: 0, scale: 0.8, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.8, y: 12 }}
          whileTap={{ scale: 0.95 }}
          transition={spring}
        >
          <Sparkles className="size-4" aria-hidden />
          Jasper
        </motion.button>
      )}
    </AnimatePresence>
  );
}
