import { Modal } from '@/components/ui/modal';
import type { OccupationFormValues } from './occupationEdit';
import { OccupationForm } from './OccupationForm';

export interface CreateRequest {
  initial: OccupationFormValues;
  source: 'ui' | 'jasper';
}

interface OccupationCreateModalProps {
  request: CreateRequest | null;
  onClose: () => void;
  onCreated: () => void;
}

/** « Nouvelle occupation »: prefilled from a grid cell, the `+` menu or a Jasper draft. */
export function OccupationCreateModal({ request, onClose, onCreated }: OccupationCreateModalProps) {
  return (
    <Modal
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nouvelle occupation"
      description="Journées entières, le dernier jour inclus."
    >
      {request && (
        <OccupationForm
          target={{ kind: 'create', initial: request.initial, source: request.source }}
          onDone={onCreated}
          onBack={onClose}
        />
      )}
    </Modal>
  );
}
