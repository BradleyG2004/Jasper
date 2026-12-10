import type { JasperDraftFields, JasperDraftKind, JasperDraftPreview } from '@eenv/shared';
import { motion } from 'framer-motion';
import type { ComponentType, SVGProps } from 'react';
import { Clipboard, Close, Pencil, PlusBox } from 'pixelarticons/react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const KIND_ICONS: Record<JasperDraftKind, ComponentType<SVGProps<SVGSVGElement>>> = {
  update: Pencil,
  create: PlusBox,
  cancel: Close,
  reservation: Clipboard,
};

const KIND_LABELS: Record<JasperDraftKind, string> = {
  update: 'Brouillon de modification',
  create: 'Brouillon de création',
  cancel: 'Brouillon d’annulation',
  reservation: 'Brouillon de demande de réservation',
};

function longDate(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
}

type Field = keyof JasperDraftFields;
const ROWS: { field: Field; label: string; format?: (value: string) => string }[] = [
  { field: 'envCode', label: 'Env.' },
  { field: 'typeLabel', label: 'Type' },
  { field: 'startDate', label: 'Début', format: longDate },
  { field: 'endDate', label: 'Fin', format: longDate },
  { field: 'title', label: 'Titre' },
  { field: 'description', label: 'Description' },
  {
    field: 'status',
    label: 'Statut',
    format: (value) => (value === 'cancelled' ? 'Annulée' : 'Active'),
  },
];

function display(fields: JasperDraftFields | null, row: (typeof ROWS)[number]): string {
  const value = fields?.[row.field] ?? null;
  if (value === null || value === '') return '—';
  return row.format ? row.format(value) : value;
}

function Cell({ text, changed }: { text: string; changed: boolean }) {
  return (
    <span
      className={cn(
        'line-clamp-2 min-w-0 rounded-[4px] px-1 break-words',
        changed && 'bg-diff font-medium',
      )}
    >
      {text}
    </span>
  );
}

interface JasperDraftCardProps {
  kind: JasperDraftKind;
  preview: JasperDraftPreview;
  onReject: () => void;
  /** Absent when the draft cannot be applied (no occupation behind an update). */
  onApply?: (() => void) | undefined;
  applying?: boolean;
}

/** Inline before/after preview of a mutation Jasper prepared but never applied. */
export function JasperDraftCard({
  kind,
  preview,
  onReject,
  onApply,
  applying = false,
}: JasperDraftCardProps) {
  const Icon = KIND_ICONS[kind];
  // A request has no status yet: the row would read « Active ».
  const rows = kind === 'reservation' ? ROWS.filter((row) => row.field !== 'status') : ROWS;
  return (
    <motion.section
      aria-label={KIND_LABELS[kind]}
      className="w-[min(100%,360px)] overflow-hidden rounded-card bg-surface shadow-soft ring-1 ring-separator"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
    >
      <header className="flex items-start gap-2 border-b border-separator px-3 py-2.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-text">
          <Icon className="size-3.5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-label-3 uppercase">
            {KIND_LABELS[kind]}
          </p>
          <h3 className="text-[13px] font-semibold text-label">{preview.summary}</h3>
        </div>
      </header>

      <div className="grid grid-cols-[auto_1fr_1fr] gap-x-2 gap-y-1 px-3 py-2.5 text-xs text-label">
        <span />
        <span className="px-1 text-[11px] font-semibold text-label-3">Avant</span>
        <span className="px-1 text-[11px] font-semibold text-label-3">Après</span>
        {rows.map((row) => {
          const before = display(preview.before, row);
          const after = display(preview.after, row);
          const changed = before !== after;
          return [
            <span key={`${row.field}-l`} className="text-label-2">
              {row.label}
            </span>,
            <Cell
              key={`${row.field}-b`}
              text={before}
              changed={changed && preview.before !== null}
            />,
            <Cell key={`${row.field}-a`} text={after} changed={changed} />,
          ];
        })}
      </div>

      {preview.reason !== undefined && (
        <p className="px-3 pb-2 text-xs text-label-2">Motif : {preview.reason}</p>
      )}

      <footer className="flex justify-end gap-2 border-t border-separator px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onReject}>
          Rejeter
        </Button>
        <Button
          size="sm"
          disabled={applying}
          onClick={() => {
            if (onApply) onApply();
            else toast('Ce brouillon ne peut pas être appliqué.');
          }}
        >
          Appliquer
        </Button>
      </footer>
    </motion.section>
  );
}
