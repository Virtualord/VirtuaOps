'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { NavRail } from './nav-rail';
import { Topbar } from './topbar';

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <TooltipProvider delayDuration={250} skipDelayDuration={120}>
      <a
        href="#workspace-content"
        className="focus-ring fixed top-4 left-4 z-[100] -translate-y-24 rounded-full bg-ink px-4 py-2 text-[12px] font-medium text-surface transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>
      <div className="mx-auto flex min-h-dvh w-full max-w-[1720px] gap-3 p-3 lg:gap-4 lg:p-4">
        <NavRail />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[30px] border border-border bg-surface shadow-soft">
          <Topbar />
          <main id="workspace-content" className="min-w-0 flex-1">
            <div key={pathname} className="animate-rise p-4 sm:p-5 lg:p-7 xl:p-9">
              {children}
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
