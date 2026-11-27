import type { Occupation } from '@eenv/shared';
import type * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { formatPeriod } from '@/lib/format';

interface OccupationDetailsModalProps {
  occupation: Occupation | null;
  onClose: () => void;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-baseline gap-3 py-2.5">
      <dt className="text-[13px] text-label-2">{label}</dt>
      <dd className="min-w-0 text-[13px] text-label">{children}</dd>
    </div>
  );
}

/** Read-only details of an occupation (iteration 1: no edition). */
export function OccupationDetailsModal({ occupation, onClose }: OccupationDetailsModalProps) {
  return (
    <Modal
      open={occupation !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={occupation?.title ?? ''}
      description={occupation ? formatPeriod(occupation) : undefined}
    >
      {occupation && (
        <>
          {occupation.description && (
            <p className="mb-3 rounded-control bg-fill px-3 py-2.5 text-[13px] leading-relaxed text-label">
              {occupation.description}
            </p>
          )}
          <dl className="divide-y divide-separator">
            <Row label="Environnement">
              <Badge variant="brand">{occupation.environment.code}</Badge>{' '}
              <span className="text-label-2">{occupation.environment.label}</span>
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
                <span className="text-label-2">· {occupation.type.category}</span>
              </span>
            </Row>
            <Row label="Période">{formatPeriod(occupation)}</Row>
            <Row label="Demandeur">
              {occupation.requesterLabel ?? occupation.requesterUpn ?? (
                <span className="text-label-3">—</span>
              )}
            </Row>
            <Row label="Auteur">
              <span className="break-all">{occupation.authorUpn}</span>
            </Row>
          </dl>
        </>
      )}
    </Modal>
  );
}
