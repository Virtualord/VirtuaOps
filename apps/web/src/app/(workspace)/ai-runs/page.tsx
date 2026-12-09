'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Search, Sparkles } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { AI_RUN_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { AIRunListItem } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { AIRunSheet } from '@/components/ai-runs/ai-run-sheet';

const RUN_TABS = [
  { value: '', label: 'All runs' },
  { value: 'QUEUED', label: 'Queued' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'WAITING_FOR_APPROVAL', label: 'Waiting' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'FAILED', label: 'Failed' },
];

function AIRunsContent() {
  const { organizationId } = useWorkspace();
  const searchParams = useSearchParams();
  const focus = searchParams.get('focus');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(focus);

  useEffect(() => {
    if (focus) setSelectedId(focus);
  }, [focus]);

  const query = useQuery({
    queryKey: ['ai-runs', organizationId, { status, search, page }],
    queryFn: () =>
      api.getList<AIRunListItem>(organizationPath(organizationId, '/ai-runs'), {
        status: status || undefined,
        search: search || undefined,
        page,
        limit: 20,
        sort: 'createdAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
    refetchInterval: 30_000,
  });

  const runs = query.data?.data ?? [];
  const activeCount = runs.filter(
    (run) => run.status === 'RUNNING' || run.status === 'QUEUED',
  ).length;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="AI operations"
        title="The run ledger."
        description="Every investigation is durable, scoped to one organization and recorded as observable stages. Hidden model reasoning is never stored."
        actions={
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface-raised px-3 py-2">
            <span className="relative flex size-2">
              {activeCount > 0 ? (
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-signal-strong opacity-60" />
              ) : null}
              <span className="relative inline-flex size-2 rounded-full bg-signal-strong" />
            </span>
            <span className="font-mono text-[10px] text-ink-secondary">
              {activeCount > 0
                ? `${activeCount} active on this page`
                : 'No active runs on this page'}
            </span>
          </div>
        }
      />

      <section className="card overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <FilterTabs
            options={RUN_TABS}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            label="AI run status"
          />
          <div className="relative w-full lg:max-w-xs">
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
              placeholder="Search by ticket…"
              aria-label="Search AI runs"
              className="h-9 pl-9 text-[12px]"
            />
          </div>
        </div>

        {query.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-16 w-full" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState
              error={query.error}
              title="The AI run ledger could not load"
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : runs.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Sparkles aria-hidden="true" />}
              title={status || search ? 'No runs match' : 'No investigations yet'}
              description={
                status || search
                  ? 'Change the filter or clear the search to see more of the ledger.'
                  : 'Open a ticket and choose Investigate, or let a new ticket queue its first run automatically.'
              }
              className="min-h-56"
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(run.id)}
                    className="focus-ring block w-full px-4 py-3.5 text-left transition-colors hover:bg-surface-inset/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-ink">{run.id.slice(-8)}</span>
                      <StatusBadge
                        meta={AI_RUN_STATUS_META[run.status]}
                        className="h-5 px-2 text-[9px]"
                      />
                    </div>
                    <p className="mt-1 line-clamp-1 text-[12px] font-medium text-ink">
                      #{run.ticket.number} · {run.ticket.subject}
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-tertiary">
                      {run.ticket.customer.name} ·{' '}
                      {run.model?.replace('nvidia/', '') ?? 'model n/a'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] text-ink-tertiary">
                      <span>{run.currentStep?.replaceAll('_', ' ') ?? 'No step'}</span>
                      <span>{run._count?.toolExecutions ?? 0} tools</span>
                      {run.approvals[0] ? (
                        <span>{run.approvals[0].status.toLowerCase()}</span>
                      ) : null}
                      <span className="ml-auto">{formatRelative(run.createdAt)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Run</th>
                    <th className="px-3 py-2.5 font-medium">Ticket</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Step</th>
                    <th className="px-3 py-2.5 font-medium">Tools</th>
                    <th className="px-3 py-2.5 font-medium">Approval</th>
                    <th className="px-4 py-2.5 text-right font-medium">Started</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id} className="group">
                      <td className="border-t border-border px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedId(run.id)}
                          className="focus-ring block max-w-[220px] rounded-sm text-left"
                        >
                          <span className="flex items-center gap-2 font-mono text-[10px] text-ink">
                            {run.id.slice(-8)}
                            <ArrowUpRight
                              className="size-3 text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block truncate text-[9.5px] text-ink-tertiary">
                            {run.model?.replace('nvidia/', '') ?? 'model n/a'}
                          </span>
                        </button>
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        <Link
                          href={`/tickets/${run.ticket.id}`}
                          className="focus-ring block max-w-[280px] rounded-sm text-[11.5px] text-ink hover:underline"
                        >
                          <span className="block font-mono text-[9.5px] text-ink-tertiary">
                            #{run.ticket.number} · {run.ticket.customer.name}
                          </span>
                          <span className="block truncate">{run.ticket.subject}</span>
                        </Link>
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        <StatusBadge meta={AI_RUN_STATUS_META[run.status]} />
                      </td>
                      <td className="border-t border-border px-3 py-3 text-[10.5px] text-ink-secondary">
                        {run.currentStep?.replaceAll('_', ' ') ?? '—'}
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[10.5px] text-ink-secondary">
                        {run._count?.toolExecutions ?? 0}
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        {run.approvals[0] ? (
                          <Badge
                            tone={
                              run.approvals[0].status === 'PENDING'
                                ? 'signal'
                                : run.approvals[0].status === 'REJECTED' ||
                                    run.approvals[0].status === 'FAILED'
                                  ? 'danger'
                                  : 'success'
                            }
                            dot={false}
                            className="h-5 px-2 text-[9px]"
                          >
                            {run.approvals[0].status.toLowerCase()}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-ink-tertiary">—</span>
                        )}
                      </td>
                      <td className="border-t border-border px-4 py-3 text-right font-mono text-[10px] text-ink-tertiary">
                        {formatRelative(run.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager meta={query.data?.meta} onPageChange={setPage} label="runs" />
          </>
        )}
      </section>

      <AIRunSheet
        runId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}

export default function AIRunsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[50vh] w-full rounded-panel" />}>
      <AIRunsContent />
    </Suspense>
  );
}
