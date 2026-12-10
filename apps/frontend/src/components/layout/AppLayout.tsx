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

/** App shell: sidebar on the left, translucent top bar + scrollable content on the right. */
export function AppLayout({ title, actions, banner, children }: AppLayoutProps) {
  return (
    // isolate: the background canvas (-z-10) paints above this bg-app, below the content.
    <div className="isolate flex h-full bg-app">
      <NeonBackground />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <TopBar title={title} actions={actions} />
        {banner}
        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
