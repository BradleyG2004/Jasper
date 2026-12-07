import type * as React from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppLayoutProps {
  title: string;
  actions?: React.ReactNode;
  /** Sticky row under the top bar (filters). */
  banner?: React.ReactNode;
  children: React.ReactNode;
}

/** App shell: sidebar on the left, translucent top bar + scrollable content on the right. */
export function AppLayout({ title, actions, banner, children }: AppLayoutProps) {
  return (
    <div className="flex h-full bg-app">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <TopBar title={title} actions={actions} />
        {banner}
        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
