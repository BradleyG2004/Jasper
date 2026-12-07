import type { Environment, OccupationType } from '@eenv/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Dialog } from 'radix-ui';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { fade, spring } from '@/lib/motion';
import { CodeChipList } from './CodeMultiSelect';
import type { CalendarFilters } from './filterState';
import { envOptions, typeOptions } from './options';
import { PeriodFilter } from './PeriodFilter';
import { SearchFilter } from './SearchFilter';

interface FilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: CalendarFilters;
  onChange: (patch: Partial<CalendarFilters>) => void;
  onSearch: (q: string) => void;
  onReset: () => void;
  environments: readonly Environment[];
  types: readonly OccupationType[];
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold text-label">{title}</h3>
      {children}
    </section>
  );
}

/** Small screens (< 900 px): every filter stacked in a bottom sheet sliding up. */
export function FilterSheet({
  open,
  onOpenChange,
  filters,
  onChange,
  onSearch,
  onReset,
  environments,
  types,
}: FilterSheetProps) {
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
              />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.div
                className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col rounded-t-[20px] bg-surface shadow-float ring-1 ring-separator outline-none"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={spring}
              >
                <span className="mx-auto mt-2 h-1 w-9 rounded-full bg-fill-strong" aria-hidden />
                <Dialog.Title className="px-4 pt-2 pb-3 text-[17px] font-semibold text-label">
                  Filtres
                </Dialog.Title>
                <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
                  <Section title="Période">
                    <div className="overflow-x-auto">
                      <PeriodFilter
                        period={filters.period}
                        range={filters.range}
                        onChange={(period, range) => {
                          onChange({ period, range });
                        }}
                      />
                    </div>
                  </Section>
                  <Section title="Recherche">
                    <SearchFilter value={filters.q} onChange={onSearch} className="w-full" />
                  </Section>
                  <Section title="Environnements">
                    <CodeChipList
                      label="Environnements"
                      options={envOptions(environments)}
                      selected={filters.envs}
                      onChange={(envs) => {
                        onChange({ envs });
                      }}
                    />
                  </Section>
                  <Section title="Types">
                    <CodeChipList
                      label="Types"
                      display="label"
                      options={typeOptions(types)}
                      selected={filters.types}
                      onChange={(typeCodes) => {
                        onChange({ types: typeCodes });
                      }}
                    />
                  </Section>
                </div>
                <footer className="flex justify-between gap-2 border-t border-separator px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  <Button variant="ghost" onClick={onReset} className="text-brand-text">
                    Réinitialiser
                  </Button>
                  <Button onClick={close}>Afficher le calendrier</Button>
                </footer>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
