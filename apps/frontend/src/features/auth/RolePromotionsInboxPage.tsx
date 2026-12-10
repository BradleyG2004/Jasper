import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox } from 'pixelarticons/react';
import { useState } from 'react';
import type * as React from 'react';
import type { RolePromotionRequest } from '@eenv/shared';
import { reasonSchema } from '@eenv/shared/auth';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/field';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { describeApiError } from './formErrors';
import { PENDING_PROMOTIONS_KEY, PROMOTIONS_KEY } from './promotionKeys';

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

function RejectModal({
  request,
  onClose,
}: {
  request: RolePromotionRequest | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const reject = useMutation({
    mutationFn: (input: { id: string; reason: string }) =>
      api.rejectPromotion(input.id, input.reason),
    onSuccess: async (rejected) => {
      await queryClient.invalidateQueries({ queryKey: PROMOTIONS_KEY });
      toast(`Demande de ${rejected.user.displayName} refusée`);
      setReason('');
      onClose();
    },
    onError: (err) => {
      const { fields, message } = describeApiError(err);
      setError(fields.reason ?? message);
    },
  });

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = reasonSchema.safeParse(reason);
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success && request) reject.mutate({ id: request.id, reason: parsed.data });
  }

  return (
    <Modal
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Refuser la demande"
      description={request ? `${request.user.displayName} sera prévenu·e par email.` : undefined}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Motif du refus" error={error}>
          {(control) => (
            <Textarea
              {...control}
              maxLength={500}
              autoFocus
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" variant="destructive" disabled={reject.isPending}>
            Refuser
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function RolePromotionsInboxPage() {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState<RolePromotionRequest | null>(null);
  const pending = useQuery({
    queryKey: PENDING_PROMOTIONS_KEY,
    queryFn: () => api.promotions('pending'),
  });
  const approve = useMutation({
    mutationFn: api.approvePromotion,
    onSuccess: async (approved) => {
      await queryClient.invalidateQueries({ queryKey: PROMOTIONS_KEY });
      toast(`${approved.user.displayName} est maintenant valideur`);
    },
    onError: (err) => {
      toast(describeApiError(err).message ?? 'Approbation impossible', 'error');
    },
  });

  return (
    <AppLayout title="Demandes de promotion">
      <div className="flex max-w-3xl flex-col gap-3">
        {pending.isError && (
          <Card role="alert" className="text-[13px] text-humanis">
            Impossible de charger les demandes : {pending.error.message}
          </Card>
        )}
        {pending.data?.length === 0 && (
          <Card className="flex items-center gap-3 text-[13px] text-label-2">
            <Inbox className="size-5" aria-hidden /> Aucune demande en attente.
          </Card>
        )}
        {pending.data?.map((request) => (
          <Card key={request.id} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[15px] font-semibold text-label">{request.user.displayName}</p>
                <p className="text-[13px] text-label-2">{request.user.email}</p>
              </div>
              <time dateTime={request.createdAt} className="text-xs text-label-2">
                {dateTime.format(new Date(request.createdAt))}
              </time>
            </div>
            <blockquote className="border-l-2 border-separator pl-3 text-[13px] whitespace-pre-line text-label">
              {request.reason}
            </blockquote>
            <div className="flex gap-2">
              <Button
                disabled={approve.isPending}
                onClick={() => {
                  approve.mutate(request.id);
                }}
              >
                Approuver
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setRejecting(request);
                }}
              >
                Rejeter
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <RejectModal
        request={rejecting}
        onClose={() => {
          setRejecting(null);
        }}
      />
    </AppLayout>
  );
}
