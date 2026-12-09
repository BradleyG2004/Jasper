import { ClipboardPlus, Plus, Wrench } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';

const itemClass =
  'flex h-8 cursor-default items-center gap-2 rounded-[6px] px-2 text-[13px] text-label outline-none select-none data-highlighted:bg-fill data-disabled:text-label-3';

/** Valideur `+` menu of the calendar; the direct intervention arrives with iteration 4. */
export function NewRequestMenu() {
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
            className={itemClass}
            onSelect={() => void navigate('/reservations/new')}
          >
            <ClipboardPlus className="size-4" aria-hidden /> Nouvelle demande de réservation
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} disabled>
            <Wrench className="size-4" aria-hidden /> Créer une intervention (direct)
            <span className="ml-auto text-xs">itération 4</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
