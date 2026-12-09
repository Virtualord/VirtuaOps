'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  CheckCheck,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatRelative } from '@/lib/format';
import { TICKET_CATEGORY_LABELS, TICKET_PRIORITY_META, TICKET_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { AnalyticsOverview, TrendPoint } from '@/lib/types';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { MetricCard } from '@/components/shared/metric-card';
import { TrendChart } from '@/components/charts/trend-chart';
import { cn } from '@/lib/cn';

const RANGES = [7, 14, 30, 90] as const;
const PRIORITY_COLORS: Record<string, string> = {
  URGENT: 'var(--danger)',
  HIGH: 'var(--warning)',
  MEDIUM: 'var(--info)',
  LOW: 'var(--sage)',
};

function AnalyticsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading analytics">
      <Skeleton className="h-24 rounded-panel" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-32 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-[340px] rounded-panel" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-[320px] rounded-panel" />
        <Skeleton className="h-[320px] rounded-panel" />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const { organizationId, organization } = useWorkspace();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', organizationId],
    queryFn: () =>
      api.getData<AnalyticsOverview>(organizationPath(organizationId, '/analytics/overview')),
    enabled: Boolean(organizationId),
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics', 'trends', organizationId, range],
    queryFn: () =>
      api.getData<TrendPoint[]>(organizationPath(organizationId, '/analytics/trends'), {
        days: range,
      }),
    enabled: Boolean(organizationId),
  });

  if (overviewQuery.isLoading) return <AnalyticsSkeleton />;
  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorState
        error={overviewQuery.error ?? new Error('Analytics are unavailable.')}
        title="Analytics could not load"
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const overview = overviewQuery.data;
  const categoryData = [...overview.tickets.byCategory]
    .sort((a, b) => b.count - a.count)
    .map((item) => ({
      name: TICKET_CATEGORY_LABELS[item.category],
      count: item.count,
    }));
  const priorityData = overview.tickets.byPriority.map((item) => ({
    name: TICKET_PRIORITY_META[item.priority].label,
    value: item.count,
    priority: item.priority,
  }));
  const resolvedShare =
    overview.tickets.total === 0
      ? 0
      : Math.round(
          ((overview.tickets.byStatus.find((group) => group.status === 'RESOLVED')?.count ?? 0) /
            overview.tickets.total) *
            100,
        );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Operational intelligence"
        title="Measure the work, not the noise."
        description="Queue health, response speed, AI acceptance and the value currently waiting on a human decision — all scoped to this workspace."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-full bg-surface-inset p-1">
              {RANGES.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRange(days)}
                  aria-pressed={range === days}
                  className={cn(
                    'focus-ring rounded-full px-2.5 py-1 font-mono text-[10px] transition-colors',
                    range === days ? 'bg-ink text-surface' : 'text-ink-secondary hover:text-ink',
                  )}
                >
                  {days}d
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void overviewQuery.refetch();
                void trendsQuery.refetch();
              }}
            >
              <RefreshCw aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Open queue"
          value={overview.tickets.open}
          detail={`${overview.tickets.urgent} urgent · ${overview.tickets.overdue} overdue`}
          icon={<TriangleAlert aria-hidden="true" />}
        />
        <MetricCard
          label="First response"
          value={
            overview.tickets.averageFirstResponseMinutes === null
              ? '—'
              : `${overview.tickets.averageFirstResponseMinutes}m`
          }
          detail="Average across 30 days"
          icon={<Timer aria-hidden="true" />}
        />
        <MetricCard
          label="AI acceptance"
          value={overview.ai.acceptanceRate === null ? '—' : `${overview.ai.acceptanceRate}%`}
          detail={`${overview.ai.completed} completed · ${overview.ai.failed} failed`}
          icon={<Sparkles aria-hidden="true" />}
        />
        <MetricCard
          label="Pending value"
          value={formatCurrency(overview.approvals.pendingValue)}
          detail={`${overview.approvals.pending} decisions · ${overview.approvals.highRiskPending} high risk`}
          tone="ink"
          icon={<ShieldCheck aria-hidden="true" />}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <section className="card min-w-0 p-5 lg:p-6 xl:col-span-8">
          <SectionHeading
            title={`Ticket flow · ${range} days`}
            description="Created against resolved. The gap is work in progress."
            action={
              <span className="font-mono text-[10px] text-ink-tertiary">
                {resolvedShare}% resolved overall
              </span>
            }
          />
          <div className="mt-4 flex items-center gap-5 text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-ink" aria-hidden="true" />
              Created
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-signal-strong" aria-hidden="true" />
              Resolved
            </span>
          </div>
          <div className="mt-2">
            {trendsQuery.isLoading ? (
              <Skeleton className="h-[250px] w-full" />
            ) : (
              <TrendChart data={trendsQuery.data ?? []} height={270} />
            )}
          </div>
        </section>

        <div className="min-w-0 space-y-3 xl:col-span-4">
          <section className="panel min-w-0 p-5">
            <SectionHeading
              title="Priority mix"
              description="Open and historical tickets by urgency."
            />
            <div className="mt-2 flex items-center gap-3">
              <div className="h-[150px] w-[150px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={priorityData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={66}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {priorityData.map((entry) => (
                        <Cell key={entry.priority} fill={PRIORITY_COLORS[entry.priority]} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0]?.payload as
                          { name: string; value: number } | undefined;
                        if (!item) return null;
                        return (
                          <div className="rounded-xl border border-border bg-surface-raised px-3 py-2 text-[11px] shadow-float">
                            <span className="text-ink-secondary">{item.name}</span>{' '}
                            <span className="font-mono text-ink">{item.value}</span>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="min-w-0 flex-1 space-y-1.5">
                {priorityData.map((item) => (
                  <li
                    key={item.priority}
                    className="flex items-center justify-between gap-2 text-[10.5px]"
                  >
                    <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                      <span
                        className="size-1.5 rounded-full"
                        style={{ background: PRIORITY_COLORS[item.priority] }}
                        aria-hidden="true"
                      />
                      {item.name}
                    </span>
                    <span className="font-mono text-ink">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="ink-panel rounded-panel p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[9px] tracking-[0.12em] text-rail-ink/40 uppercase">
                  Automation quality
                </p>
                <p className="mt-2 text-[14px] font-medium text-rail-ink">
                  {overview.ai.toolSuccessRate === null
                    ? 'No tool evidence yet'
                    : `${overview.ai.toolSuccessRate}% tool success`}
                </p>
              </div>
              <Sparkles className="size-4 text-signal" aria-hidden="true" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                { label: 'Active', value: overview.ai.active },
                { label: 'Waiting', value: overview.ai.waitingForApproval },
                { label: 'Completed', value: overview.ai.completed },
              ].map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-2"
                >
                  <p className="data-number text-lg text-rail-ink">{metric.value}</p>
                  <p className="font-mono text-[8px] tracking-[0.08em] text-rail-ink/40 uppercase">
                    {metric.label}
                  </p>
                </div>
              ))}
            </div>
            <Link
              href="/ai-runs"
              className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded-full bg-rail-ink px-3 py-1.5 text-[10.5px] font-medium text-rail transition-colors hover:bg-signal"
            >
              Open run ledger
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <section className="panel min-w-0 p-5 lg:p-6 xl:col-span-7">
          <SectionHeading
            title="Tickets by category"
            description="Where demand concentrates across the operation."
          />
          <div className="mt-4 h-[300px] min-w-0">
            {categoryData.length === 0 ? (
              <p className="flex h-full items-center justify-center text-[12px] text-ink-secondary">
                No categorized tickets yet.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryData}
                  layout="vertical"
                  margin={{ left: 10, right: 18, top: 4, bottom: 4 }}
                >
                  <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 5" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fill: 'var(--ink-tertiary)',
                      fontSize: 9,
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={112}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--ink-secondary)', fontSize: 10 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-inset)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0]?.payload as
                        { name: string; count: number } | undefined;
                      if (!item) return null;
                      return (
                        <div className="rounded-xl border border-border bg-surface-raised px-3 py-2 text-[11px] shadow-float">
                          <span className="text-ink-secondary">{item.name}</span>{' '}
                          <span className="font-mono text-ink">{item.count}</span>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="count" fill="var(--ink)" radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="panel min-w-0 p-5 xl:col-span-5">
          <SectionHeading
            title="SLA watch"
            description="Open tickets closest to or past their target."
            action={
              <StatusBadge
                meta={
                  overview.tickets.overdue > 0
                    ? { label: `${overview.tickets.overdue} overdue`, tone: 'danger' }
                    : { label: 'Inside target', tone: 'success' }
                }
              />
            }
          />
          <div className="mt-4 space-y-2">
            {overview.slaRisk.length === 0 ? (
              <p className="rounded-xl bg-surface-inset px-3 py-4 text-[11.5px] text-ink-secondary">
                No SLA exposure in the current queue.
              </p>
            ) : (
              overview.slaRisk.slice(0, 6).map((ticket) => (
                <Link
                  key={ticket.id}
                  href={`/tickets/${ticket.id}`}
                  className="focus-ring flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 transition-colors hover:bg-surface-inset"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] font-medium text-ink">
                      #{ticket.number} {ticket.subject}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <StatusBadge
                        meta={TICKET_STATUS_META[ticket.status]}
                        className="h-5 px-2 text-[9px]"
                      />
                      <span className="text-[9.5px] text-ink-tertiary">{ticket.customer.name}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[9.5px] text-danger">
                    {ticket.slaDueAt ? formatRelative(ticket.slaDueAt) : '—'}
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <section className="panel p-4">
          <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
            <Timer className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Resolution time
          </div>
          <p className="data-number mt-2 text-2xl font-medium">
            {overview.tickets.averageResolutionHours === null
              ? '—'
              : `${overview.tickets.averageResolutionHours}h`}
          </p>
          <p className="mt-1 text-[10.5px] text-ink-tertiary">Average across resolved tickets</p>
        </section>
        <section className="panel p-4">
          <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
            <CheckCheck className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Resolved · 7 days
          </div>
          <p className="data-number mt-2 text-2xl font-medium">{overview.tickets.resolved7d}</p>
          <p className="mt-1 text-[10.5px] text-ink-tertiary">
            {overview.tickets.total} tickets in total
          </p>
        </section>
        <section className="panel p-4">
          <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
            <Clock className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Customers
          </div>
          <p className="data-number mt-2 text-2xl font-medium">{overview.customers.total}</p>
          <p className="mt-1 text-[10.5px] text-ink-tertiary">
            {overview.customers.vip} VIP · {overview.customers.atRisk} at risk
          </p>
        </section>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-panel border border-border bg-surface/60 px-4 py-3">
        <p className="text-[10.5px] text-ink-tertiary">
          Reporting window is relative to now. Workspace timezone: {organization?.timezone ?? 'UTC'}
          .
        </p>
        <Link
          href="/audit"
          className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium text-ink-secondary hover:bg-surface-inset hover:text-ink"
        >
          Audit trail
          <ArrowRight className="size-3" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
