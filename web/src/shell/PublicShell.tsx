// The logo and the app's name, shared by sign-in and the pages off /app/. Its own module, so
// the Checkout return and Page not found pages never load the admin shell.
import { APP_NAME } from '@huntclub/shared/app';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { LogoMark } from '../components/LogoMark';
import { SHELL } from '../components/ui/sizes';

/** The logo mark (24) and the app's name (15/600), 10 apart (redesign spec 6.3). */
export function Brand(props: { className?: string }) {
  return (
    <div data-slot="brand" className={cn('flex items-center gap-2.5', props.className)}>
      <LogoMark size={SHELL.logo} className="shrink-0" />
      <span className="text-brand">{APP_NAME}</span>
    </div>
  );
}

/**
 * Pages off /app/ (Checkout return, Page not found): no sign-in, so no club or nav; a bar with
 * the brand over the admin's content column.
 */
export function PublicShell(props: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-background">
      <header className="flex h-14 items-center border-b border-border px-4 docked:px-6">
        <Brand />
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-10 docked:px-6">
        {props.children}
      </main>
    </div>
  );
}
