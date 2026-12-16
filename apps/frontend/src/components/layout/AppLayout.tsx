import type * as React from 'react';
import { NeonBackground } from './NeonBackground';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface AppLayoutProps {
  title: string;
  actions?: React.ReactNode;
  /** Sticky row under the top bar (filters). */
  banner?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * App shell: sidebar on the left, translucent top bar + scrollable content on the right.
 * Printed (PDF export), only the page content remains, unclipped.
 */
export function AppLayout({ title, actions, banner, children }: AppLayoutProps) {
  return (
    // isolate: the neon background (-z-10) paints above this bg-app, below the content.
    <div className="isolate flex h-full bg-app print:block print:h-auto print:bg-white">
      <div className="contents print:hidden">
        <NeonBackground />
        <Sidebar />
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto print:block print:overflow-visible">
        <div className="contents print:hidden">
          <TopBar title={title} actions={actions} />
          {banner}
        </div>
        <main className="flex-1 p-5 print:p-0">{children}</main>
      </div>
    </div>
  );
}
