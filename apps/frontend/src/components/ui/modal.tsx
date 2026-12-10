import { AnimatePresence, motion } from 'framer-motion';
import { Close } from 'pixelarticons/react';
import { Dialog } from 'radix-ui';
import type * as React from 'react';
import { fade, spring } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Button } from './button';

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** Centered modal over a blurred backdrop, with spring enter/exit (Radix Dialog for a11y). */
function Modal({
  open,
  onOpenChange,
  title,
  description,
  footer,
  className,
  children,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-overlay backdrop-blur-md"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
              <Dialog.Content
                asChild
                forceMount
                {...(description === undefined && { 'aria-describedby': undefined })}
              >
                <motion.div
                  className={cn(
                    'pointer-events-auto w-full max-w-lg rounded-card bg-surface p-6 shadow-float ring-1 ring-separator outline-none',
                    className,
                  )}
                  initial={{ opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: 4 }}
                  transition={spring}
                >
                  <header className="mb-4 flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <Dialog.Title className="text-[17px] font-semibold tracking-tight text-label">
                        {title}
                      </Dialog.Title>
                      {description !== undefined && (
                        <Dialog.Description className="mt-0.5 text-[13px] text-label-2">
                          {description}
                        </Dialog.Description>
                      )}
                    </div>
                    <Dialog.Close asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Fermer"
                        className="-mr-2 -mt-1"
                      >
                        <Close />
                      </Button>
                    </Dialog.Close>
                  </header>
                  {children}
                  {footer !== undefined && (
                    <footer className="mt-6 flex justify-end gap-2">{footer}</footer>
                  )}
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

export { Modal };
