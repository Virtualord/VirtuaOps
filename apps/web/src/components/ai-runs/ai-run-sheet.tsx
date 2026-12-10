'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  Database,
  FileSearch,
  GitBranch,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatDateTime, formatDuration, formatRelative } from '@/lib/format';
import { AI_RUN_STATUS_META, APPROVAL_STATUS_META, TICKET_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { AIRun } from '@/lib/types';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { JsonBlock } from '@/components/shared/json-block';
import { cn } from '@/lib/cn';

const STAGES = [
  { key: 'classification', title: 'Classification', icon: FileSearch },
  { key: 'retrieval', title: 'Policy retrieval', icon: Database },
  { key: 'investigation', title: 'Investigation', icon: Sparkles },
  { key: 'proposal', title: 'Proposal', icon: ShieldCheck },
  { key: 'output', title: 'Outcome', icon: CheckCircle2 },
] as const;

function labelize(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (letter) => letter.toUpperCase());
}

function renderValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value.join(', ');
  }
  return null;
}

function RecordSummary({ value }: { value: Record<string, unknown> | null }) {
  if (!value) {
    return (
      <p className="text-[11.5px] text-ink-tertiary">This stage has not produced a result yet.</p>
    );
  }
  const entries = Object.entries(value);
  const simple = entries.filter(([, item]) => renderValue(item) !== null).slice(0, 8);
  return (
    <div className="space-y-2.5">
      {simple.length > 0 ? (
        <dl className="divide-y divide-border/70">
          {simple.map(([key, item]) => (
            <div
              key={key}
              className="flex items-start justify-between gap-4 py-2 first:pt-0 last:pb-0"
            >
              <dt className="shrink-0 text-[11px] text-ink-tertiary">{labelize(key)}</dt>
              <dd className="max-w-[72%] text-right text-[11.5px] leading-relaxed break-words whitespace-pre-wrap text-ink">
                {renderValue(item)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <JsonBlock value={value} label="Stage data" />
    </div>
  );
}

function RunDetail({ run }: { run: AIRun }) {
  const latestApproval = run.approvals[0];
  const progress = STAGES.filter((stage) => run[stage.key] !== null).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-5 pb-6 sm:px-7">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge meta={AI_RUN_STATUS_META[run.status]} />
          <Badge tone="neutral" dot={false}>
            {progress}/5 stages
          </Badge>
          <span className="font-mono text-[10px] text-ink-tertiary">
            {(run.model ?? 'unknown').replace('nvidia/', '')}
          </span>
        </div>

        <h2 className="mt-3 text-[22px] leading-tight font-semibold tracking-[-0.03em] text-ink">
          <Link
            href={`/tickets/${run.ticket.id}`}
            className="focus-ring inline-flex items-start gap-1.5 rounded-sm hover:underline"
          >
            <span className="font-mono text-[13px] font-normal text-ink-tertiary">
              #{run.ticket.number}
            </span>
            {run.ticket.subject}
            <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
          </Link>
        </h2>
        <p className="mt-1.5 text-[11.5px] text-ink-secondary">
          {run.ticket.customer.name} · Ticket{' '}
          {TICKET_STATUS_META[run.ticket.status].label.toLowerCase()}
          {run.currentStep ? ` · Step ${run.currentStep.replaceAll('_', ' ')}` : ''}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Started', value: run.startedAt ? formatRelative(run.startedAt) : 'Queued' },
            {
              label: 'Duration',
              value: run.startedAt
                ? formatDuration(run.startedAt, run.completedAt ?? undefined)
                : '—',
            },
            { label: 'Tools', value: String(run.toolExecutions.length) },
            { label: 'Checkpoints', value: String(run.checkpoints?.length ?? 0) },
          ].map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl border border-border bg-surface-raised px-3 py-2.5"
            >
              <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                {metric.label}
              </p>
              <p className="data-number mt-1 text-[13px] text-ink">{metric.value}</p>
            </div>
          ))}
        </div>

        {run.error ? (
          <div className="mt-4 rounded-card border border-danger/25 bg-danger-soft px-3.5 py-3 text-[11.5px] leading-relaxed text-danger">
            <p className="font-medium">Run failed</p>
            <p className="mt-1">{run.error}</p>
          </div>
        ) : null}

        <section className="mt-5 space-y-2.5">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <GitBranch className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Workflow stages
          </h3>
          {STAGES.map((stage, index) => {
            const Icon = stage.icon;
            const stageValue = run[stage.key];
            const complete = stageValue !== null;
            const active = run.status === 'RUNNING' && !complete && index === progress;
            return (
              <details
                key={stage.key}
                open={complete && index === progress - 1}
                className={cn(
                  'group rounded-card border bg-surface-raised',
                  active ? 'border-signal-strong/60' : 'border-border',
                )}
              >
                <summary className="focus-ring flex cursor-pointer list-none items-center gap-3 rounded-card px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-full',
                      complete
                        ? 'bg-success-soft text-success'
                        : active
                          ? 'bg-signal text-signal-ink'
                          : 'bg-surface-inset text-ink-tertiary',
                    )}
                  >
                    {complete ? (
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    ) : active ? (
                      <CircleDashed className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Icon className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium text-ink">{stage.title}</span>
                    <span className="block font-mono text-[9px] tracking-[0.08em] text-ink-tertiary uppercase">
                      {complete ? 'Recorded' : active ? 'In progress' : 'Not reached'}
                    </span>
                  </span>
                  <span className="font-mono text-[9px] text-ink-tertiary">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </summary>
                <div className="border-t border-border px-4 py-3.5">
                  <RecordSummary value={stageValue} />
                </div>
              </details>
            );
          })}
        </section>

        <section className="mt-5">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Wrench className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Tool executions
            <span className="font-mono text-[9.5px] font-normal text-ink-tertiary">
              {run.toolExecutions.length}
            </span>
          </h3>
          {run.toolExecutions.length === 0 ? (
            <p className="mt-2 rounded-xl bg-surface-inset/55 px-3 py-3 text-[11.5px] text-ink-secondary">
              No tools have run yet. Tools execute only after the relevant stage produces a valid
              call.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {run.toolExecutions.map((tool) => (
                <li
                  key={tool.id}
                  className="rounded-card border border-border bg-surface-raised p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10.5px] font-medium text-ink">
                      {tool.toolName}
                    </span>
                    <Badge
                      tone={
                        tool.status === 'EXECUTED' || tool.status === 'SUCCEEDED'
                          ? 'success'
                          : tool.status === 'FAILED'
                            ? 'danger'
                            : 'neutral'
                      }
                      dot={false}
                      className="h-5 px-2 text-[9px]"
                    >
                      {tool.status.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[9px] text-ink-tertiary">
                    {tool.startedAt
                      ? formatDuration(tool.startedAt, tool.completedAt ?? undefined)
                      : formatRelative(tool.createdAt)}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <JsonBlock value={tool.arguments} label="Arguments" />
                    <JsonBlock
                      value={tool.result}
                      label="Result"
                      defaultOpen={Boolean(tool.result)}
                    />
                  </div>
                  {tool.error ? (
                    <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-2 text-[10.5px] text-danger">
                      {tool.error}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {latestApproval ? (
          <section className="mt-5">
            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <ShieldCheck className="size-3.5 text-ink-tertiary" aria-hidden="true" />
              Approvals raised
            </h3>
            <ul className="mt-2 space-y-1.5">
              {run.approvals.map((approval) => (
                <li key={approval.id}>
                  <Link
                    href={`/approvals?focus=${approval.id}`}
                    className="focus-ring flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5 transition-colors hover:bg-surface-inset"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-medium text-ink">
                        {approval.title}
                      </span>
                      <span className="block font-mono text-[9px] tracking-[0.08em] text-ink-tertiary uppercase">
                        {approval.type.replaceAll('_', ' ')}
                      </span>
                    </span>
                    <StatusBadge
                      meta={APPROVAL_STATUS_META[approval.status]}
                      className="h-5 px-2 text-[9px]"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {run.checkpoints?.length ? (
          <section className="mt-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Database className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Durable checkpoints
              </h3>
              <span className="font-mono text-[9.5px] text-ink-tertiary">
                {run.checkpoints.length} stored
              </span>
            </div>
            <ol className="mt-2 space-y-1">
              {run.checkpoints.map((checkpoint, index) => (
                <li
                  key={checkpoint.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-surface-inset/50 px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-[9px] text-ink-tertiary">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate text-[11px] font-medium text-ink">
                      {checkpoint.step.replaceAll('_', ' ')}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[9px] text-ink-tertiary">
                    {formatDateTime(checkpoint.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <p className="mt-5 rounded-xl bg-surface-inset/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-tertiary">
          This ledger records the workflow's observable stages, validated outputs, tool execution
          records and checkpoints. Hidden model reasoning is never stored or shown.
        </p>
      </div>
    </div>
  );
}

export function AIRunSheet({
  runId,
  open,
  onOpenChange,
}: {
  runId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { organizationId } = useWorkspace();
  const query = useQuery({
    queryKey: ['ai-run', organizationId, runId],
    queryFn: () => api.getData<AIRun>(organizationPath(organizationId, `/ai-runs/${runId}`)),
    enabled: open && Boolean(organizationId && runId),
    refetchInterval: (queryState) => {
      const status = queryState.state.data?.status;
      return status === 'QUEUED' || status === 'RUNNING' ? 4_000 : false;
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-[760px]" className="p-0">
        <DialogTitle className="sr-only">AI investigation detail</DialogTitle>
        <DialogDescription className="sr-only">
          Observed workflow stages, tool execution records and approval history for this
          investigation.
        </DialogDescription>
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-7">
          <div>
            <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
              AI run ledger
            </p>
            <p className="mt-1 text-[13px] font-medium text-ink">Investigation detail</p>
          </div>
          {query.isFetching ? (
            <span className="font-mono text-[9px] tracking-[0.08em] text-ink-tertiary uppercase">
              Refreshing
            </span>
          ) : null}
        </div>
        {query.isLoading ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-52 w-full" />
          </div>
        ) : query.isError || !query.data ? (
          <div className="p-6">
            <p className="text-[13px] text-danger">This AI run could not load.</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <RunDetail run={query.data} />
        )}
      </SheetContent>
    </Dialog>
  );
}
