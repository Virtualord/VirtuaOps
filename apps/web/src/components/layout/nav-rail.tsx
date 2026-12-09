'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useWorkspace } from '@/providers/workspace-provider';
import { NAV_ITEMS } from './navigation';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function NavRail() {
  const pathname = usePathname();
  const { can } = useWorkspace();
  const items = NAV_ITEMS.filter((item) => can(item.permission));

  return (
    <aside
      className="sticky top-4 hidden h-[calc(100dvh-32px)] w-[76px] shrink-0 flex-col items-center rounded-[30px] bg-rail px-2 py-4 text-rail-ink shadow-[0_30px_60px_-40px_rgb(0_0_0_/_0.8)] lg:flex"
      aria-label="Primary navigation"
    >
      <Link
        href="/"
        className="focus-ring mb-5 grid size-11 shrink-0 place-items-center rounded-full bg-rail-ink text-rail transition-transform hover:scale-[1.03]"
        aria-label="VirtuaOps overview"
      >
        <span className="font-mono text-[15px] font-semibold tracking-[-0.08em]">V.</span>
      </Link>

      <nav className="flex w-full flex-1 [scrollbar-width:none] flex-col items-center gap-1 overflow-y-auto py-1 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'focus-ring group relative grid size-11 shrink-0 place-items-center rounded-2xl text-rail-ink/55 transition-colors hover:bg-white/[0.08] hover:text-rail-ink',
                    active && 'bg-white/10 text-rail-ink',
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                  {active ? (
                    <span
                      className="absolute -left-2.5 h-4 w-0.5 rounded-full bg-signal"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="sr-only">{item.label}</span>
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>

      <div className="mt-3 flex flex-col items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href="/tickets"
              className="focus-ring grid size-11 place-items-center rounded-full bg-signal text-signal-ink transition-colors hover:bg-signal-strong"
              aria-label="Open tickets"
            >
              <Plus className="size-[18px]" strokeWidth={2} aria-hidden="true" />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">Open tickets</TooltipContent>
        </Tooltip>
      </div>
    </aside>
  );
}
