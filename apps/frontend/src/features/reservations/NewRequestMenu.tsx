import { ClipboardPlus, Plus, Wrench } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { menuItemClass } from '@/components/ui/menu';

/** Valideur `+` menu of the calendar: a reservation request, or a direct occupation. */
export function NewRequestMenu({ onCreateOccupation }: { onCreateOccupation: () => void }) {
  const navigate = useNavigate();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button size="sm" aria-label="Nouveau">
          <Plus aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-64 rounded-control bg-surface p-1 shadow-float ring-1 ring-separator"
        >
          <DropdownMenu.Item
            className={menuItemClass}
            onSelect={() => void navigate('/reservations/new')}
          >
            <ClipboardPlus className="size-4" aria-hidden /> Nouvelle demande de réservation
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItemClass} onSelect={onCreateOccupation}>
            <Wrench className="size-4" aria-hidden /> Créer une occupation (direct)
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
