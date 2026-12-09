'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Inbox, Search, Sparkles } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatRelative, truncate } from '@/lib/format';
import { AI_RUN_STATUS_META, TICKET_PRIORITY_META, TICKET_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { TicketListItem } from '@/lib/types';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';

interface TicketQueueProps {
  activeTicketId?: string;
  compact?: boolean;
  className?: string;
}

export function TicketQueue({ activeTicketId, compact = false, className }: TicketQueueProps) {
  const { organizationId } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const limit = compact ? 15 : 20;

  const query = useQuery({
    queryKey: ['tickets', organizationId, { search, status, priority, mine, page, limit }],
    queryFn: () =>
      api.getList<TicketListItem>(organizationPath(organizationId, '/tickets'), {
        search: search || undefined,
        status: status || undefined,
        priority: priority || undefined,
        assigneeId: mine ? 'me' : undefined,
        page,
        limit,
        sort: 'updatedAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
    refetchInterval: 30_000,
  });

  const tickets = query.data?.data ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(search || status || priority || mine);

  function clearFilters() {
    setSearch('');
    setStatus('');
    setPriority('');
    setMine(false);
    setPage(1);
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className={cn('space-y-2.5 border-b border-border', compact ? 'p-3' : 'p-4')}>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-tertiary"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search tickets…"
            aria-label="Search tickets"
            className={cn('pl-9', compact ? 'h-9 text-[12px]' : 'h-10')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className={cn(compact ? 'h-8 text-[11px]' : 'h-9')}
          >
            <option value="">All statuses</option>
            {Object.entries(TICKET_STATUS_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </Select>
          <Select
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by priority"
            className={cn(compact ? 'h-8 text-[11px]' : 'h-9')}
          >
            <option value="">Any priority</option>
            {Object.entries(TICKET_PRIORITY_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </Select>
          <button
            type="button"
            onClick={() => {
              setMine((current) => !current);
              setPage(1);
            }}
            aria-pressed={mine}
            className={cn(
              'focus-ring h-9 rounded-full border px-3 text-[11px] font-medium transition-colors',
              mine
                ? 'border-ink bg-ink text-surface'
                : 'border-border bg-surface-raised text-ink-secondary hover:border-border-strong hover:text-ink',
              compact && 'h-8',
            )}
          >
            Mine
          </button>
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="focus-ring ml-auto rounded-full px-2 py-1 text-[10.5px] text-ink-tertiary transition-colors hover:text-ink"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.isLoading ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className={compact ? 'p-3' : 'p-5'}>
            <EmptyState
              icon={<Inbox aria-hidden="true" />}
              title={hasFilters ? 'No tickets match' : 'The queue is clear'}
              description={
                hasFilters
                  ? 'Clear the filters or search a different customer, ticket number or subject.'
                  : 'New tickets will appear here with their customer, status and AI activity.'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
              className="min-h-48"
            />
          </div>
        ) : compact ? (
          <ul>
            {tickets.map((ticket) => {
              const active = ticket.id === activeTicketId;
              const aiRun = ticket.aiRuns[0];
              return (
                <li key={ticket.id} className="border-b border-border/70 last:border-b-0">
                  <Link
                    href={`/tickets/${ticket.id}`}
                    className={cn(
                      'focus-ring block px-3 py-3 transition-colors hover:bg-surface-inset/70',
                      active && 'bg-surface-inset',
                    )}
                    aria-current={active ? 'page' : undefined}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] text-ink-tertiary">
                        #{ticket.number}
                      </span>
                      <span className="text-[9.5px] text-ink-tertiary">
                        {formatRelative(ticket.updatedAt)}
                      </span>
                    </div>
                    <p
                      className={cn(
                        'mt-1 line-clamp-2 text-[12.5px] leading-snug',
                        active ? 'font-semibold text-ink' : 'font-medium text-ink',
                      )}
                    >
                      {ticket.subject}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <StatusBadge
                        meta={TICKET_STATUS_META[ticket.status]}
                        className="h-5 px-2 text-[9px]"
                      />
                      {ticket.priority !== 'LOW' && ticket.priority !== 'MEDIUM' ? (
                        <StatusBadge
                          meta={TICKET_PRIORITY_META[ticket.priority]}
                          className="h-5 px-2 text-[9px]"
                        />
                      ) : null}
                      {aiRun && (aiRun.status === 'RUNNING' || aiRun.status === 'QUEUED') ? (
                        <Sparkles
                          className="size-3 text-ink-tertiary"
                          aria-label="AI investigating"
                        />
                      ) : null}
                      <span className="ml-auto truncate text-[10px] text-ink-tertiary">
                        {ticket.customer.name}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {tickets.map((ticket) => {
                const aiRun = ticket.aiRuns[0];
                return (
                  <li key={ticket.id}>
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="focus-ring block px-4 py-3.5 transition-colors hover:bg-surface-inset/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-tertiary">
                          #{ticket.number}
                        </span>
                        <span className="shrink-0 font-mono text-[9.5px] text-ink-tertiary">
                          {formatRelative(ticket.updatedAt)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[12.5px] font-medium text-ink">
                        {ticket.subject}
                      </p>
                      <p className="mt-1 truncate text-[10.5px] text-ink-tertiary">
                        {ticket.customer.name}
                        {ticket.customer.company ? ` · ${ticket.customer.company}` : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          meta={TICKET_STATUS_META[ticket.status]}
                          className="h-5 px-2 text-[9px]"
                        />
                        <StatusBadge
                          meta={TICKET_PRIORITY_META[ticket.priority]}
                          className="h-5 px-2 text-[9px]"
                        />
                        {aiRun ? (
                          <Badge
                            tone={AI_RUN_STATUS_META[aiRun.status].tone}
                            className="h-5 px-2 text-[9px]"
                          >
                            {AI_RUN_STATUS_META[aiRun.status].label}
                          </Badge>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left">
                <thead className="sticky top-0 z-10 bg-surface/95 backdrop-blur">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Ticket</th>
                    <th className="px-3 py-2.5 font-medium">Customer</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Priority</th>
                    <th className="px-3 py-2.5 font-medium">AI</th>
                    <th className="px-4 py-2.5 text-right font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket) => {
                    const aiRun = ticket.aiRuns[0];
                    return (
                      <tr key={ticket.id} className="group">
                        <td className="border-t border-border px-4 py-3">
                          <Link
                            href={`/tickets/${ticket.id}`}
                            className="focus-ring block rounded-sm"
                          >
                            <span className="flex items-center gap-2">
                              <span className="font-mono text-[10px] text-ink-tertiary">
                                #{ticket.number}
                              </span>
                              <span className="max-w-[320px] truncate text-[12.5px] font-medium text-ink group-hover:underline">
                                {ticket.subject}
                              </span>
                            </span>
                            <span className="mt-0.5 block max-w-[420px] truncate text-[11px] text-ink-tertiary">
                              {truncate(ticket.description.replaceAll('\n', ' '), 110)}
                            </span>
                          </Link>
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <span className="block text-[12px] text-ink">{ticket.customer.name}</span>
                          <span className="block text-[10.5px] text-ink-tertiary">
                            {ticket.customer.company ?? ticket.customer.email}
                          </span>
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <StatusBadge meta={TICKET_STATUS_META[ticket.status]} />
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <StatusBadge meta={TICKET_PRIORITY_META[ticket.priority]} />
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          {aiRun ? (
                            <Badge tone={AI_RUN_STATUS_META[aiRun.status].tone}>
                              {AI_RUN_STATUS_META[aiRun.status].label}
                            </Badge>
                          ) : (
                            <span className="text-[10.5px] text-ink-tertiary">—</span>
                          )}
                        </td>
                        <td className="border-t border-border px-4 py-3 text-right">
                          <span className="font-mono text-[10px] text-ink-tertiary">
                            {formatRelative(ticket.updatedAt)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
          <p className="text-[10.5px] text-ink-tertiary">
            {meta.total} ticket{meta.total === 1 ? '' : 's'} · page {meta.page} of {meta.totalPages}
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={meta.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((current) => current + 1)}
              aria-label="Next page"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
