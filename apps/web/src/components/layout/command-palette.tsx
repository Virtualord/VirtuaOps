'use client';

import { useDeferredValue, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Inbox, Search, Users } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { useWorkspace } from '@/providers/workspace-provider';
import type { CustomerSummary, TicketListItem } from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { NAV_ITEMS } from './navigation';

interface PaletteItem {
  id: string;
  label: string;
  detail: string;
  href: string;
  kind: 'page' | 'ticket' | 'customer';
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const deferredQuery = useDeferredValue(query.trim());
  const router = useRouter();
  const { organizationId, can } = useWorkspace();

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const ticketsQuery = useQuery({
    queryKey: ['tickets', 'palette', organizationId, deferredQuery],
    queryFn: () =>
      api.getList<TicketListItem>(organizationPath(organizationId, '/tickets'), {
        search: deferredQuery,
        limit: 4,
      }),
    enabled: open && Boolean(organizationId) && deferredQuery.length >= 2,
    staleTime: 10_000,
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'palette', organizationId, deferredQuery],
    queryFn: () =>
      api.getList<CustomerSummary>(organizationPath(organizationId, '/customers'), {
        search: deferredQuery,
        limit: 3,
      }),
    enabled: open && Boolean(organizationId) && deferredQuery.length >= 2,
    staleTime: 10_000,
  });

  const items = useMemo<PaletteItem[]>(() => {
    const normalized = deferredQuery.toLowerCase();
    const pages = NAV_ITEMS.filter(
      (item) =>
        can(item.permission) && (!normalized || item.label.toLowerCase().includes(normalized)),
    ).map((item) => ({
      id: `page:${item.href}`,
      label: item.label,
      detail: 'Go to page',
      href: item.href,
      kind: 'page' as const,
    }));

    if (deferredQuery.length < 2) return pages.slice(0, 7);

    const tickets = (ticketsQuery.data?.data ?? []).map((ticket) => ({
      id: `ticket:${ticket.id}`,
      label: `#${ticket.number} ${ticket.subject}`,
      detail: `${ticket.customer.name} · ${ticket.status.replaceAll('_', ' ')}`,
      href: `/tickets/${ticket.id}`,
      kind: 'ticket' as const,
    }));
    const customers = (customersQuery.data?.data ?? []).map((customer) => ({
      id: `customer:${customer.id}`,
      label: customer.name,
      detail: customer.company ?? customer.email,
      href: `/customers?focus=${customer.id}`,
      kind: 'customer' as const,
    }));

    return [...pages.slice(0, 3), ...tickets, ...customers];
  }, [deferredQuery, can, ticketsQuery.data, customersQuery.data]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  function go(item: PaletteItem | undefined) {
    if (!item) return;
    setOpen(false);
    router.push(item.href);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (items.length === 0 ? 0 : (current + 1) % items.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) =>
        items.length === 0 ? 0 : (current - 1 + items.length) % items.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(items[activeIndex]);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="focus-ring flex h-10 items-center gap-2 rounded-full border border-border bg-surface-raised px-3.5 text-[12.5px] text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          aria-label="Search workspace"
        >
          <Search className="size-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Search workspace</span>
          <kbd className="ml-2 hidden rounded-md border border-border bg-surface-inset px-1.5 py-0.5 font-mono text-[10px] text-ink-tertiary md:inline">
            ⌘K
          </kbd>
        </button>
      </DialogTrigger>
      <DialogContent
        hideClose
        size="lg"
        className="top-[14%] translate-y-0 overflow-hidden p-0 sm:top-[18%]"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Workspace search</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages, tickets and customers, then press enter to open a result.
        </DialogDescription>
        <div className="flex items-center gap-3 border-b border-border px-5">
          <Search className="size-4 shrink-0 text-ink-tertiary" aria-hidden="true" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search tickets, customers or pages…"
            aria-label="Search tickets, customers or pages"
            className="h-14 rounded-none border-0 bg-transparent px-0 text-[15px] focus-visible:border-0 focus-visible:outline-none"
          />
          <kbd className="rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] text-ink-tertiary">
            ESC
          </kbd>
        </div>

        <div className="max-h-[min(54vh,460px)] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-ink-secondary">
              No matches. Try a ticket number, customer name or order.
            </p>
          ) : (
            <ul role="listbox" aria-label="Search results">
              {items.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => go(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                      index === activeIndex ? 'bg-surface-inset' : 'hover:bg-surface-inset/70',
                    )}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-raised text-ink-secondary [&_svg]:size-3.5">
                      {item.kind === 'ticket' ? (
                        <Inbox aria-hidden="true" />
                      ) : item.kind === 'customer' ? (
                        <Users aria-hidden="true" />
                      ) : (
                        <ArrowRight aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">
                        {item.label}
                      </span>
                      <span className="block truncate text-[11.5px] text-ink-tertiary capitalize">
                        {item.detail}
                      </span>
                    </span>
                    {index === activeIndex ? (
                      <span className="font-mono text-[10px] text-ink-tertiary">↵</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border bg-surface-inset/60 px-4 py-2 text-[10.5px] text-ink-tertiary">
          <span>↑↓ to move · ↵ to open</span>
          <span>VirtuaOps search</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
