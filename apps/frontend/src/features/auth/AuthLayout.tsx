import type { ComponentType, SVGProps } from 'react';
import type * as React from 'react';
import logoUrl from '@/assets/mh-logo-placeholder.svg';
import { Blob } from '@/components/decor/Blob';
import { Card } from '@/components/ui/card';
import { NeonBackground } from '@/components/layout/NeonBackground';

interface AuthLayoutProps {
  title: string;
  description?: React.ReactNode;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** Links under the card. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/** Centered card shell of the signed-out pages (login, sign-up, reset...). */
export function AuthLayout({ title, description, icon: Icon, footer, children }: AuthLayoutProps) {
  return (
    <main className="relative isolate flex min-h-full flex-col items-center justify-center gap-6 overflow-hidden bg-app px-4 py-10">
      <NeonBackground />
      <Blob size={520} seed={11} className="absolute -top-40 -right-40 -z-10 opacity-40" />
      <Blob size={360} seed={23} className="absolute -bottom-32 -left-24 -z-10 opacity-30" />
      <Blob
        size={180}
        seed={31}
        color="var(--mh-red)"
        className="absolute right-[12%] bottom-[10%] -z-10 opacity-20"
      />
      <div className="flex items-center gap-2.5">
        <img src={logoUrl} alt="" className="size-9" />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold text-label">État env</p>
          <p className="text-xs text-label-2">Malakoff Humanis</p>
        </div>
      </div>
      <Card className="w-full max-w-sm bg-surface/85 p-6 backdrop-blur-xl">
        <header className="mb-5">
          <h1 className="flex items-center gap-2 text-[19px] font-semibold tracking-tight text-label">
            {Icon && <Icon className="size-5 text-brand" aria-hidden />}
            {title}
          </h1>
          {description !== undefined && (
            <p className="mt-1 text-[13px] text-label-2">{description}</p>
          )}
        </header>
        {children}
      </Card>
      {footer !== undefined && (
        <div className="flex flex-col items-center gap-1.5 text-[13px] text-label-2">{footer}</div>
      )}
    </main>
  );
}
