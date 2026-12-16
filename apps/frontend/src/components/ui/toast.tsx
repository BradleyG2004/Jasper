import { Close, WarningDiamond } from 'pixelarticons/react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

export type ToastVariant = 'info' | 'error';

interface ToastItem {
  id: number;
  title: string;
  variant: ToastVariant;
}

// Tiny module-level store: `toast()` can be called from anywhere (hooks, handlers).
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function setItems(next: ToastItem[]) {
  items = next;
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Shows a transient notification (top centre: never covers the Jasper input). */
function toast(title: string, variant: ToastVariant = 'info') {
  setItems([...items, { id: nextId++, title, variant }]);
}

function dismiss(id: number) {
  setItems(items.filter((item) => item.id !== id));
}

/** Mount once near the root. */
function Toaster() {
  const current = useSyncExternalStore(subscribe, () => items);
  return (
    <ToastPrimitive.Provider duration={5000} swipeDirection="up" label="Notification">
      {current.map((item) => (
        <ToastPrimitive.Root
          key={item.id}
          type={item.variant === 'error' ? 'foreground' : 'background'}
          onOpenChange={(open) => {
            if (!open) dismiss(item.id);
          }}
          className={cn(
            'flex items-start gap-3 rounded-control px-4 py-3 text-[13px] font-medium shadow-float ring-1',
            'data-[state=open]:animate-toast-in data-[swipe=end]:animate-toast-out',
            item.variant === 'error'
              ? 'bg-danger text-danger-fg ring-danger'
              : 'vibrancy text-label ring-separator',
          )}
        >
          {item.variant === 'error' && (
            <WarningDiamond className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <ToastPrimitive.Title className="flex-1">{item.title}</ToastPrimitive.Title>
          <ToastPrimitive.Close aria-label="Fermer" className="opacity-70 hover:opacity-100">
            <Close className="size-4" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="fixed top-4 left-1/2 z-[60] flex w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2 outline-none" />
    </ToastPrimitive.Provider>
  );
}

export { toast, Toaster };
