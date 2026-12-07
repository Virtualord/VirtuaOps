'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check, ChevronsUpDown, LogOut, Menu, Settings, UsersRound } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAuth } from '@/providers/auth-provider';
import { useWorkspace } from '@/providers/workspace-provider';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  SheetContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NAV_ITEMS, navItemForPath } from './navigation';
import { CommandPalette } from './command-palette';
import { NotificationsMenu } from './notifications-menu';

export function Topbar() {
  const pathname = usePathname();
  const { session, selectedOrganization, selectOrganization, logout } = useAuth();
  const { organization, can } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = navItemForPath(pathname);
  const user = session?.user;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/88 px-4 py-3 backdrop-blur-xl lg:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Open navigation"
              >
                <Menu aria-hidden="true" />
              </Button>
            </DialogTrigger>
            <SheetContent side="left" width="max-w-[300px]" className="p-0">
              <DialogTitle className="sr-only">Navigation</DialogTitle>
              <DialogDescription className="sr-only">Workspace destinations</DialogDescription>
              <div className="flex h-full flex-col bg-rail p-5 text-rail-ink">
                <Link
                  href="/"
                  className="mb-6 flex items-center gap-3"
                  onClick={() => setMobileOpen(false)}
                >
                  <span className="grid size-10 place-items-center rounded-full bg-rail-ink font-mono text-sm font-semibold text-rail">
                    V.
                  </span>
                  <span>
                    <span className="block text-[15px] font-semibold">VirtuaOps</span>
                    <span className="block text-[11px] text-rail-ink/55">Operations workspace</span>
                  </span>
                </Link>
                <nav className="flex-1 space-y-1 overflow-y-auto" aria-label="Mobile navigation">
                  {NAV_ITEMS.filter((item) => can(item.permission)).map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.href === '/'
                        ? pathname === '/'
                        : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-rail-ink/65 transition-colors hover:bg-white/[0.08] hover:text-rail-ink',
                          active && 'bg-white/10 text-rail-ink',
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>
                {user ? (
                  <div className="mt-4 flex items-center gap-3 border-t border-white/10 pt-4">
                    <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-rail-ink">{user.name}</p>
                      <p className="truncate text-[10.5px] text-rail-ink/50">{user.email}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            </SheetContent>
          </Dialog>

          <Link
            href="/"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-ink font-mono text-[13px] font-semibold text-signal lg:hidden"
            aria-label="VirtuaOps overview"
          >
            V.
          </Link>

          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="focus-ring flex min-w-0 items-center gap-2 rounded-full px-1 py-1 text-left transition-colors hover:bg-surface-inset"
                  aria-label="Switch organization"
                >
                  <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
                    {selectedOrganization?.name ?? 'Workspace'}
                  </span>
                  <ChevronsUpDown
                    className="size-3.5 shrink-0 text-ink-tertiary"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
                {session?.organizations.map((organizationSummary) => (
                  <DropdownMenuItem
                    key={organizationSummary.id}
                    onSelect={() => selectOrganization(organizationSummary.id)}
                    className="justify-between"
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{organizationSummary.name}</span>
                      <span className="block text-[10.5px] font-normal text-ink-tertiary">
                        {organizationSummary.role.toLowerCase()} · {organizationSummary.memberCount}{' '}
                        members
                      </span>
                    </span>
                    {organizationSummary.id === selectedOrganization?.id ? (
                      <Check className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">
                    <Settings aria-hidden="true" />
                    Workspace settings
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <span className="h-3.5 w-px bg-border" aria-hidden="true" />
            <span className="truncate text-[12.5px] text-ink-secondary">
              {current?.label ?? 'Workspace'}
            </span>
            {organization?.plan === 'DEMO' || organization?.slug === 'northstar-supply' ? (
              <span className="rounded-full bg-signal px-2 py-0.5 font-mono text-[9px] font-medium tracking-[0.08em] text-signal-ink uppercase">
                Demo
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <CommandPalette />
          <NotificationsMenu />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="focus-ring ml-0.5 rounded-full"
                aria-label="Account menu"
              >
                {user ? <Avatar name={user.name} src={user.avatarUrl} size="sm" /> : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-60">
              <div className="px-3 py-2.5">
                <p className="text-[12.5px] font-semibold text-ink">{user?.name}</p>
                <p className="truncate text-[11px] text-ink-tertiary">{user?.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings aria-hidden="true" />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/team">
                  <UsersRound aria-hidden="true" />
                  Team
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void logout()}
                className="text-danger [&_svg]:text-danger"
              >
                <LogOut aria-hidden="true" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
