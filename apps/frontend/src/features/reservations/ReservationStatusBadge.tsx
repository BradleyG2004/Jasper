import type { ReservationStatus } from '@eenv/shared';
import { Badge } from '@/components/ui/badge';

const STATUS: Record<
  ReservationStatus,
  { label: string; variant: 'pending' | 'approved' | 'humanis' | 'neutral' }
> = {
  pending: { label: 'En attente', variant: 'pending' },
  approved: { label: 'Approuvée', variant: 'approved' },
  rejected: { label: 'Rejetée', variant: 'humanis' },
  cancelled: { label: 'Annulée', variant: 'neutral' },
};

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const { label, variant } = STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
