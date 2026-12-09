'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  Inbox,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatDate, formatRelative, formatTime } from '@/lib/format';
import { approvalAmount, approvalCurrency, isOverdue } from '@/lib/domain';
import {
  APPROVAL_TYPE_LABELS,
  RISK_META,
  TICKET_PRIORITY_META,
  TICKET_STATUS_META,
} from '@/lib/labels';
import { useAuth } from '@/providers/auth-provider';
import { useWorkspace } from '@/providers/workspace-provider';
import type { AnalyticsOverview, Approval, TrendPoint } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendChart } from '@/components/charts/trend-chart';
import { MetricCard } from '@/components/shared/metric-card';
import { cn } from '@/lib/cn';

const RANGES = [7, 14, 30] as const;

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading overview">
      <Skeleton className="h-24 w-full rounded-panel" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-36 rounded-card" />
        ))}
      </div>
      <div className="grid gap-3 xl:grid-cols-12">
        <Skeleton className="h-[380px] rounded-panel xl:col-span-8" />
        <div className="min-w-0 space-y-3 xl:col-span-4">
          <Skeleton className="h-44 rounded-panel" />
          <Skeleton className="h-52 rounded-panel" />
        </div>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { organizationId, organization } = useWorkspace();
  const { session } = useAuth();
  const [range, setRange] = useState<(typeof RANGES)[number]>(14);

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', organizationId],
    queryFn: () =>
      api.getData<AnalyticsOverview>(organizationPath(organizationId, '/analytics/overview')),
    enabled: Boolean(organizationId),
    refetchInterval: 60_000,
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics', 'trends', organizationId, range],
    queryFn: () =>
      api.getData<TrendPoint[]>(organizationPath(organizationId, '/analytics/trends'), {
        days: range,
      }),
    enabled: Boolean(organizationId),
  });

  const approvalsQuery = useQuery({
    queryKey: ['approvals', 'pending', organizationId, 'overview'],
    queryFn: () =>
      api.getList<Approval>(organizationPath(organizationId, '/approvals'), {
        status: 'PENDING',
        limit: 3,
      }),
    enabled: Boolean(organizationId),
    refetchInterval: 60_000,
  });

  if (overviewQuery.isLoading) return <DashboardSkeleton />;

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
        <p className="text-[16px] font-semibold">The overview could not load</p>
        <p className="mt-1 max-w-sm text-[13px] text-ink-secondary">
          Check the API connection and retry. Your session is still active.
        </p>
        <Button className="mt-5" onClick={() => void overviewQuery.refetch()}>
          <RefreshCw aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }

  const overview = overviewQuery.data;
  const pendingApprovals = approvalsQuery.data?.data ?? [];
  const firstName = session?.user.name.split(' ')[0] ?? 'there';
  const openRate =
    overview.tickets.total === 0
      ? 0
      : Math.round((overview.tickets.open / overview.tickets.total) * 100);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2">
            {organization?.name ?? 'Workspace'}
            <span className="size-0.5 rounded-full bg-ink-tertiary" aria-hidden="true" />
            {formatDate(new Date())}
            <span className="rounded-full bg-signal px-2 py-0.5 font-sans text-[9px] font-semibold tracking-[0.04em] text-signal-ink normal-case">
              Demo workspace
            </span>
          </span>
        }
        title={
          <>
            {firstName}, the queue is{' '}
            <span className="inline-flex -translate-y-1 items-center rounded-full bg-signal px-4 pt-0.5 pb-1.5 text-[0.72em] text-signal-ink">
              in context.
            </span>
          </>
        }
        description="One working surface for the queue, the evidence behind each recommendation, and the decisions that still need a person."
        actions={
          <>
            <Button variant="outline" size="md" onClick={() => void overviewQuery.refetch()}>
              <RefreshCw aria-hidden="true" />
              Refresh
            </Button>
            <Button asChild size="md">
              <Link href="/tickets">
                Open ticket queue
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Open tickets"
          value={overview.tickets.open}
          detail={
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{overview.tickets.urgent} urgent</span>
              <span className="size-0.5 rounded-full bg-ink-tertiary/60" aria-hidden="true" />
              <span className={overview.tickets.overdue > 0 ? 'text-danger' : undefined}>
                {overview.tickets.overdue} overdue
              </span>
            </span>
          }
          icon={<Inbox aria-hidden="true" />}
        />
        <MetricCard
          label="First response"
          value={
            overview.tickets.averageFirstResponseMinutes === null
              ? '—'
              : `${overview.tickets.averageFirstResponseMinutes}m`
          }
          detail={`Average across ${overview.tickets.total} tickets`}
          icon={<Timer aria-hidden="true" />}
        />
        <MetricCard
          label="Resolved · 7 days"
          value={overview.tickets.resolved7d}
          detail={`Average resolution ${overview.tickets.averageResolutionHours ?? '—'}h`}
          icon={<CheckCheck aria-hidden="true" />}
        />
        <MetricCard
          label="Pending value"
          value={formatCurrency(overview.approvals.pendingValue)}
          detail={`${overview.approvals.pending} decisions · ${overview.approvals.highRiskPending} high risk`}
          icon={<ShieldCheck aria-hidden="true" />}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <section className="card flex min-w-0 flex-col p-5 lg:p-6 xl:col-span-8">
          <SectionHeading
            title={
              <span className="inline-flex items-center gap-2.5">
                Ticket flow
                <span className="font-mono text-[10px] font-normal text-ink-tertiary">
                  {openRate}% still open
                </span>
              </span>
            }
            description="Created and resolved tickets across the selected window."
            action={
              <div className="flex items-center gap-1 rounded-full bg-surface-inset p-1">
                {RANGES.map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setRange(days)}
                    className={cn(
                      'focus-ring rounded-full px-2.5 py-1 font-mono text-[10px] transition-colors',
                      range === days ? 'bg-ink text-surface' : 'text-ink-secondary hover:text-ink',
                    )}
                    aria-pressed={range === days}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            }
          />
          <div className="mt-4 flex flex-wrap items-center gap-5 text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-ink" aria-hidden="true" />
              Created
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-signal-strong" aria-hidden="true" />
              Resolved
            </span>
            <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] text-ink-tertiary">
              <span className="size-1.5 animate-[soft-pulse_2.4s_ease-in-out_infinite] rounded-full bg-success" />
              Updating live
            </span>
          </div>
          <div className="mt-2 flex-1">
            {trendsQuery.isLoading ? (
              <Skeleton className="h-[250px] w-full" />
            ) : (
              <TrendChart data={trendsQuery.data ?? []} />
            )}
          </div>
          <div className="mt-4 grid grid-cols-3 divide-x divide-border rounded-card border border-border bg-surface-inset/55">
            <div className="px-4 py-3">
              <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                Total
              </p>
              <p className="data-number mt-1 text-lg">{overview.tickets.total}</p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                By category
              </p>
              <p className="mt-1 truncate text-[11.5px] text-ink-secondary">
                {overview.tickets.byCategory[0]
                  ? `${overview.tickets.byCategory[0].category.replaceAll('_', ' ').toLowerCase()} leads`
                  : 'No tickets yet'}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                AI runs
              </p>
              <p className="data-number mt-1 text-lg">{overview.ai.totalRuns}</p>
            </div>
          </div>
        </section>

        <div className="min-w-0 space-y-3 xl:col-span-4">
          <section className="ink-panel relative overflow-hidden rounded-panel p-5 lg:p-6">
            <div
              className="pointer-events-none absolute -top-12 -right-12 size-40 rounded-full border border-white/10"
              aria-hidden="true"
            />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[9.5px] tracking-[0.14em] text-rail-ink/40 uppercase">
                  AI operations
                </p>
                <p className="mt-3 text-[15px] leading-snug font-medium text-rail-ink">
                  {overview.ai.active > 0
                    ? `${overview.ai.active} investigation${overview.ai.active === 1 ? '' : 's'} running`
                    : 'No investigations running'}
                </p>
              </div>
              <span className="grid size-9 place-items-center rounded-full bg-signal text-signal-ink">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
            </div>
            <div className="relative mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <p className="font-mono text-[9px] tracking-[0.08em] text-rail-ink/35 uppercase">
                  Total runs
                </p>
                <p className="data-number mt-1 text-xl text-rail-ink">{overview.ai.totalRuns}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <p className="font-mono text-[9px] tracking-[0.08em] text-rail-ink/35 uppercase">
                  Acceptance
                </p>
                <p className="data-number mt-1 text-xl text-rail-ink">
                  {overview.ai.acceptanceRate === null ? '—' : `${overview.ai.acceptanceRate}%`}
                </p>
              </div>
            </div>
            <div className="relative mt-4 flex items-center justify-between gap-3">
              <p className="text-[11px] text-rail-ink/45">
                {overview.ai.waitingForApproval} waiting for human review
              </p>
              <Link
                href="/ai-runs"
                className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-rail-ink px-3 py-1.5 text-[11px] font-medium text-rail transition-colors hover:bg-signal"
              >
                Open runs
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Link>
            </div>
          </section>

          <section className="panel flex flex-col p-5">
            <SectionHeading
              title="Human decisions"
              description={`${overview.approvals.pending} waiting · ${formatCurrency(overview.approvals.pendingValue)} at stake`}
              action={
                <span className="grid size-8 place-items-center rounded-full bg-signal text-signal-ink">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                </span>
              }
            />
            <div className="mt-4 flex-1 space-y-2">
              {approvalsQuery.isLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : pendingApprovals.length === 0 ? (
                <p className="rounded-xl bg-surface-inset px-3 py-4 text-[12px] text-ink-secondary">
                  Nothing is waiting. Consequential actions will appear here for a named decision.
                </p>
              ) : (
                pendingApprovals.map((approval) => (
                  <Link
                    key={approval.id}
                    href="/approvals"
                    className="focus-ring group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-inset"
                  >
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-surface-inset font-mono text-[9px] text-ink-secondary">
                      {APPROVAL_TYPE_LABELS[approval.type]?.slice(0, 2).toUpperCase() ?? '—'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-ink">
                        {approval.title}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-ink-tertiary">
                        <StatusBadge
                          meta={RISK_META[approval.risk]}
                          className="h-5 px-2 text-[9px]"
                        />
                        <span>{APPROVAL_TYPE_LABELS[approval.type]}</span>
                        {approvalAmount(approval) !== null ? (
                          <span className="font-mono">
                            {formatCurrency(
                              approvalAmount(approval) ?? 0,
                              approvalCurrency(approval),
                            )}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="text-[10px] text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100">
                      Review →
                    </span>
                  </Link>
                ))
              )}
            </div>
            <Button asChild variant="subtle" size="sm" className="mt-4 w-full">
              <Link href="/approvals">
                Review approval queue
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </section>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <section className="panel min-w-0 p-5 lg:p-6 xl:col-span-8">
          <SectionHeading
            title="Recent tickets"
            description="The newest conversations across every channel."
            action={
              <Link
                href="/tickets"
                className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-inset hover:text-ink"
              >
                All tickets
                <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            }
          />
          <ul className="mt-4 space-y-1 sm:hidden">
            {overview.recentTickets.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  href={`/tickets/${ticket.id}`}
                  className="focus-ring block rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-inset"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="shrink-0 font-mono text-[10px] text-ink-tertiary">
                          #{ticket.number}
                        </span>
                        <span className="truncate text-[12.5px] font-medium text-ink">
                          {ticket.subject}
                        </span>
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <StatusBadge meta={TICKET_STATUS_META[ticket.status]} />
                        <span className="truncate text-[10.5px] text-ink-tertiary">
                          {ticket.customer.name}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 pt-0.5 font-mono text-[10px] text-ink-tertiary">
                      {formatRelative(ticket.createdAt)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                  <th className="pb-2 font-medium">Ticket</th>
                  <th className="pb-2 font-medium">Customer</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 text-right font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentTickets.map((ticket) => (
                  <tr key={ticket.id} className="group">
                    <td className="border-t border-border py-2.5 pr-3">
                      <Link href={`/tickets/${ticket.id}`} className="focus-ring block rounded-sm">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-ink-tertiary">
                            #{ticket.number}
                          </span>
                          <span className="max-w-[280px] truncate text-[12.5px] font-medium text-ink group-hover:underline">
                            {ticket.subject}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="border-t border-border py-2.5 pr-3 text-[12px] text-ink-secondary">
                      {ticket.customer.name}
                    </td>
                    <td className="border-t border-border py-2.5 pr-3">
                      <StatusBadge meta={TICKET_STATUS_META[ticket.status]} />
                    </td>
                    <td className="border-t border-border py-2.5 text-right font-mono text-[10px] text-ink-tertiary">
                      {formatRelative(ticket.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel min-w-0 p-5 xl:col-span-4">
          <SectionHeading
            title="SLA watch"
            description="Tickets closest to their response target."
            action={
              <span
                className={cn(
                  'grid size-8 place-items-center rounded-full',
                  overview.tickets.overdue > 0
                    ? 'bg-danger-soft text-danger'
                    : 'bg-success-soft text-success',
                )}
              >
                <TriangleAlert className="size-4" aria-hidden="true" />
              </span>
            }
          />
          <div className="mt-4 space-y-2">
            {overview.slaRisk.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-3 py-4 text-[12px] text-ink-secondary">
                No SLA exposure. Everything in the queue is inside target.
              </p>
            ) : (
              overview.slaRisk.map((ticket) => {
                const overdue = isOverdue({ slaDueAt: ticket.slaDueAt, status: ticket.status });
                return (
                  <Link
                    key={ticket.id}
                    href={`/tickets/${ticket.id}`}
                    className="focus-ring block rounded-xl border border-border px-3 py-2.5 transition-colors hover:bg-surface-inset"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium text-ink">
                        {ticket.subject}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 font-mono text-[9.5px]',
                          overdue ? 'text-danger' : 'text-ink-tertiary',
                        )}
                      >
                        {overdue
                          ? `+${formatRelative(ticket.slaDueAt).replace(' ago', '')}`
                          : formatTime(ticket.slaDueAt)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <StatusBadge
                        meta={TICKET_PRIORITY_META[ticket.priority]}
                        className="h-5 px-2 text-[9px]"
                      />
                      <span className="truncate text-[10.5px] text-ink-tertiary">
                        {ticket.customer.name}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
          <div className="mt-4 rounded-xl border border-border bg-surface-inset/60 p-3">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Human gate
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-secondary">
              {overview.approvals.pending === 0
                ? 'No consequential actions are pending. AI can investigate; only people can approve.'
                : `${overview.approvals.pending} proposed action${overview.approvals.pending === 1 ? '' : 's'} cannot move without a decision.`}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
