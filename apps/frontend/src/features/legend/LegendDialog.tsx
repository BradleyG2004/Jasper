import { CircleQuestion, Sparkles } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import type { ReservationStatus } from '@eenv/shared';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TypeIcon } from '@/features/grid/TypeIcon';
import { ReservationStatusBadge } from '@/features/reservations/ReservationStatusBadge';
import { useOccupationTypes } from '@/hooks/useCalendarData';
import { typeGroups } from './legend';

const STATUSES: ReservationStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[11px] font-semibold tracking-wide text-label-3 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Item({ sample, children }: { sample: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 text-[13px] text-label">
      <span className="flex w-10 shrink-0 justify-center">{sample}</span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** « ? » button of the top bar: what the colors, icons and badges mean. */
export function LegendButton() {
  const [open, setOpen] = useState(false);
  const types = useOccupationTypes();
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Légende"
        onClick={() => {
          setOpen(true);
        }}
      >
        <CircleQuestion aria-hidden />
      </Button>
      <Modal open={open} onOpenChange={setOpen} title="Légende">
        <div className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto pr-1">
          {typeGroups(types.data ?? []).map((group) => (
            <Section key={group.category} title={group.label}>
              <ul className="grid grid-cols-2 gap-2">
                {group.types.map((type) => (
                  <Item
                    key={type.code}
                    sample={
                      <span
                        className="grid size-6 place-items-center rounded-md"
                        style={{ backgroundColor: `${type.colorHex}22`, color: type.colorHex }}
                      >
                        <TypeIcon code={type.code} className="size-3.5" />
                      </span>
                    }
                  >
                    {type.label}
                    {type.allowsConflict && (
                      <span className="block text-xs text-label-2">peut chevaucher</span>
                    )}
                    {!type.blocksAvailability && (
                      <span className="block text-xs text-label-2">n’empêche pas les demandes</span>
                    )}
                  </Item>
                ))}
              </ul>
            </Section>
          ))}
          <Section title="Statuts des demandes">
            <ul className="flex flex-wrap gap-2">
              {STATUSES.map((status) => (
                <li key={status}>
                  <ReservationStatusBadge status={status} />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Planning">
            <ul className="flex flex-col gap-2">
              <Item
                sample={
                  <span className="relative h-5 w-8">
                    <span className="absolute inset-x-0 top-0 h-3 rounded-sm bg-brand/40" />
                    <span className="absolute inset-x-1 bottom-0 h-3 rounded-sm bg-brand ring-1 ring-surface" />
                  </span>
                }
              >
                Campagnes superposées : elles s’empilent en couches sur la même ligne.
              </Item>
              <Item
                sample={
                  <span className="rounded-full bg-fill px-1.5 text-[11px] font-semibold">
                    +2 suppléments
                  </span>
                }
              >
                Campagnes masquées faute de place : clique pour les voir.
              </Item>
              <Item
                sample={<span className="size-2.5 rounded-full bg-brand ring-1 ring-surface" />}
              >
                Campagne trop courte pour l’échelle (trimestre, semestre, année) : un point à sa
                date de début ; « ×N » quand plusieurs se touchent.
              </Item>
              <Item
                sample={
                  <span className="relative block h-5 w-8 rounded-sm bg-[repeating-linear-gradient(-45deg,rgba(42,10,8,0.18)_0_4px,transparent_4px_9px)]" />
                }
              >
                Vacation : visible sur la ligne, l’environnement reste disponible pour les demandes.
              </Item>
              <Item
                sample={
                  <span className="border-l-2 border-approved pl-1 text-[10px] font-semibold text-approved">
                    4.46
                  </span>
                }
              >
                Version P@ installée ce jour-là ; la pastille « P@ » de l’environnement donne la
                version en vigueur sur la période affichée.
              </Item>
              <Item
                sample={
                  <span className="rounded-full bg-label px-1.5 text-[10px] leading-4 font-semibold text-surface">
                    MEP 4.46
                  </span>
                }
              >
                Mise en production d’une version majeure (PROD) : un trait pointillé la reporte sur
                chaque environnement. PROD n’a pas de ligne : elle ne se réserve pas.
              </Item>
              <Item sample={<Sparkles className="size-4 text-brand" aria-hidden />}>
                Environnement suggéré, ou campagne mise en avant par Jasper (pulsation).
              </Item>
            </ul>
          </Section>
        </div>
      </Modal>
    </>
  );
}
