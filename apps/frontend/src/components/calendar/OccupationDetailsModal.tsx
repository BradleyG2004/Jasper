import type { Occupation, OccupationCategory } from '@eenv/shared';
import { Pencil } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { formatPeriod } from '@/lib/format';
import { OccupationForm } from './OccupationForm';

interface OccupationDetailsModalProps {
  occupation: Occupation | null;
  onClose: () => void;
  /** Valideurs get an edit form. */
  canEdit?: boolean;
}

const CATEGORY_LABELS: Record<OccupationCategory, string> = {
  utilisation: 'Utilisation',
  intervention: 'Intervention',
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-baseline gap-3 py-2.5">
      <dt className="text-[13px] text-label-2">{label}</dt>
      <dd className="min-w-0 text-[13px] text-label">{children}</dd>
    </div>
  );
}

/** Details of an occupation; a valideur can switch to the edit form. */
export function OccupationDetailsModal({
  occupation,
  onClose,
  canEdit = false,
}: OccupationDetailsModalProps) {
  const [editing, setEditing] = useState(false);
  const close = () => {
    setEditing(false);
    onClose();
  };
  return (
    <Modal
      open={occupation !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={occupation?.title ?? ''}
      description={occupation ? formatPeriod(occupation) : undefined}
    >
      {occupation && editing && (
        <OccupationForm
          target={{ kind: 'edit', occupation }}
          onDone={close}
          onBack={() => {
            setEditing(false);
          }}
        />
      )}
      {occupation && !editing && (
        <>
          {occupation.reservationRequestId && (
            <p className="mb-3 rounded-control bg-approved/10 px-3 py-2.5 text-[13px] text-label">
              Issue d’une demande :{' '}
              <Link
                to={`/reservations/${occupation.reservationRequestId}`}
                className="font-medium text-brand underline-offset-2 hover:underline"
              >
                voir la demande
              </Link>
            </p>
          )}
          <section aria-labelledby="occupation-description" className="mb-3">
            <h3 id="occupation-description" className="mb-1 text-[12px] font-medium text-label-2">
              Description
            </h3>
            <p className="rounded-control bg-fill px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-line text-label">
              {occupation.description ?? (
                <span className="text-label-3">
                  Aucune description.{canEdit && ' « Modifier » pour en ajouter une.'}
                </span>
              )}
            </p>
          </section>
          <dl className="divide-y divide-separator">
            <Row label="Environnement">
              <Badge variant="brand">{occupation.environment.code}</Badge>
              {occupation.environment.label !== occupation.environment.code && (
                <span className="ml-1.5 text-label-2">{occupation.environment.label}</span>
              )}
            </Row>
            <Row label="Application">
              {occupation.application ? (
                <Badge>{occupation.application.label}</Badge>
              ) : (
                <span className="text-label-2">Environnement entier</span>
              )}
            </Row>
            <Row label="Type">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: occupation.type.colorHex }}
                />
                {occupation.type.label}
                {occupation.type.label.toLowerCase() !== occupation.type.category && (
                  <Badge className="ml-1">{CATEGORY_LABELS[occupation.type.category]}</Badge>
                )}
              </span>
            </Row>
            <Row label="Interlocuteur">
              {occupation.requesterLabel ?? occupation.requesterUpn ?? (
                <span className="text-label-3">—</span>
              )}
            </Row>
            <Row label="Auteur">
              <span className="break-all">{occupation.authorUpn}</span>
            </Row>
          </dl>
          {canEdit && (
            <div className="mt-4 flex justify-end">
              <Button
                variant="secondary"
                onClick={() => {
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden /> Modifier
              </Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
