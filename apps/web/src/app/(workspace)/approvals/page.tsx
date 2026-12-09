'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Search, ShieldCheck } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatRelative } from '@/lib/format';
import { approvalAmount, approvalCurrency } from '@/lib/domain';
import { APPROVAL_STATUS_META, APPROVAL_TYPE_LABELS, RISK_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Approval } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { ApprovalSheet } from '@/components/approvals/approval-sheet';

const STATUS_TABS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'EXECUTED', label: 'Recorded' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
];

function ApprovalsContent() {
  const { organizationId } = useWorkspace();
  const searchParams = useSearchParams();
  const focus = searchParams.get('focus');
  const [status, setStatus] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(focus);

  useEffect(() => {
    if (focus) setSelectedId(focus);
  }, [focus]);

  const query = useQuery({
    queryKey: ['approvals', organizationId, { status, search, page }],
    queryFn: () =>
      api.getList<Approval>(organizationPath(organizationId, '/approvals'), {
        status: status || undefined,
        search: search || undefined,
        page,
        limit: 20,
        sort: 'requestedAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
    refetchInterval: 30_000,
  });

  const approvals = query.data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Human gate"
        title="Decisions that need a person."
        description="Every refund, reshipment and customer response waits here with its evidence, risk and scope. AI investigates; a named reviewer decides."
        actions={
          <Button asChild variant="outline" size="md">
            <Link href="/ai-runs">
              Inspect AI reasoning
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <section className="card overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <FilterTabs
            options={STATUS_TABS}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            label="Approval status"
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
              placeholder="Search approvals…"
              aria-label="Search approvals"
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
              title="The approval queue could not load"
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : approvals.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ShieldCheck aria-hidden="true" />}
              title={
                status === 'PENDING' ? 'Nothing is waiting for a decision' : 'No approvals match'
              }
              description={
                status === 'PENDING'
                  ? 'When an AI investigation proposes a consequential action, it appears here with full evidence and a named reviewer requirement.'
                  : 'Try another status or clear the search to widen the view.'
              }
              className="min-h-56"
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {approvals.map((approval) => {
                const amount = approvalAmount(approval);
                return (
                  <li key={approval.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(approval.id)}
                      className="focus-ring block w-full px-4 py-3.5 text-left transition-colors hover:bg-surface-inset/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-[12.5px] font-medium text-ink">
                          {approval.title}
                        </p>
                        <span className="shrink-0 font-mono text-[11.5px] font-medium text-ink">
                          {amount === null
                            ? '—'
                            : formatCurrency(amount, approvalCurrency(approval))}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-ink-tertiary">
                        {APPROVAL_TYPE_LABELS[approval.type]}
                        {typeof approval.proposedAction?.orderNumber === 'string'
                          ? ` · ${approval.proposedAction.orderNumber}`
                          : ''}
                        {' · '}#{approval.ticket.number}
                      </p>
                      <p className="mt-1 line-clamp-1 text-[10.5px] text-ink-secondary">
                        {approval.ticket.subject}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          meta={RISK_META[approval.risk]}
                          className="h-5 px-2 text-[9px]"
                        />
                        <StatusBadge
                          meta={APPROVAL_STATUS_META[approval.status]}
                          className="h-5 px-2 text-[9px]"
                        />
                        <span className="ml-auto font-mono text-[9px] text-ink-tertiary">
                          {formatRelative(approval.requestedAt)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Proposed action</th>
                    <th className="px-3 py-2.5 font-medium">Ticket</th>
                    <th className="px-3 py-2.5 font-medium">Risk</th>
                    <th className="px-3 py-2.5 font-medium">Value</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {approvals.map((approval) => {
                    const amount = approvalAmount(approval);
                    return (
                      <tr key={approval.id} className="group">
                        <td className="border-t border-border px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedId(approval.id)}
                            className="focus-ring block max-w-[380px] rounded-sm text-left"
                          >
                            <span className="flex items-center gap-2">
                              <span className="truncate text-[12.5px] font-medium text-ink group-hover:underline">
                                {approval.title}
                              </span>
                              <ArrowUpRight
                                className="size-3 shrink-0 text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
                                aria-hidden="true"
                              />
                            </span>
                            <span className="mt-0.5 block text-[10.5px] text-ink-tertiary">
                              {APPROVAL_TYPE_LABELS[approval.type]}
                              {typeof approval.proposedAction?.orderNumber === 'string'
                                ? ` · ${approval.proposedAction.orderNumber}`
                                : ''}
                            </span>
                          </button>
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <Link
                            href={`/tickets/${approval.ticket.id}`}
                            className="focus-ring block max-w-[220px] rounded-sm text-[11.5px] text-ink hover:underline"
                          >
                            <span className="block font-mono text-[9.5px] text-ink-tertiary">
                              #{approval.ticket.number}
                            </span>
                            <span className="block truncate">{approval.ticket.subject}</span>
                          </Link>
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <StatusBadge meta={RISK_META[approval.risk]} />
                        </td>
                        <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink">
                          {amount === null
                            ? '—'
                            : formatCurrency(amount, approvalCurrency(approval))}
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <StatusBadge meta={APPROVAL_STATUS_META[approval.status]} />
                        </td>
                        <td className="border-t border-border px-4 py-3 text-right font-mono text-[10px] text-ink-tertiary">
                          {formatRelative(approval.requestedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager meta={query.data?.meta} onPageChange={setPage} label="approvals" />
          </>
        )}
      </section>

      <ApprovalSheet
        approvalId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[50vh] w-full rounded-panel" />}>
      <ApprovalsContent />
    </Suspense>
  );
}
