import type * as React from 'react';
import { UserMenu } from '@/features/auth/UserMenu';
import { ProdReleaseBadge } from '@/features/environments/ProdReleaseBadge';
import { LegendButton } from '@/features/legend/LegendDialog';

interface TopBarProps {
  title: string;
  actions?: React.ReactNode;
}

/** Translucent toolbar (macOS vibrancy) sticking to the top of the content column. */
export function TopBar({ title, actions }: TopBarProps) {
  return (
    <header className="vibrancy sticky top-0 z-30 flex h-14 shrink-0 items-center gap-4 border-b border-separator px-5">
      <h1 className="min-w-0 flex-1 truncate text-xl font-semibold text-label">{title}</h1>
      {actions !== undefined && <div className="flex items-center gap-2">{actions}</div>}
      <ProdReleaseBadge />
      <LegendButton />
      <UserMenu />
    </header>
  );
}
