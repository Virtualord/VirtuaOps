'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  IndianRupee,
  Gavel,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatCurrency, formatDateTime, formatRelative } from '@/lib/format';
import {
  approvalAmount,
  approvalCurrency,
  approvalCustomerMessage,
  approvalOrderNumber,
} from '@/lib/domain';
import {
  APPROVAL_STATUS_META,
  APPROVAL_TYPE_LABELS,
  RISK_META,
  TICKET_STATUS_META,
} from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Approval } from '@/lib/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  SheetContent,
} from '@/components/ui/dialog';
import { Label, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { JsonBlock } from '@/components/shared/json-block';

const HIDDEN_ACTION_KEYS = new Set([
  'orderNumber',
  'amount',
  'costToBusiness',
  'currency',
  'customerMessage',
  'reason',
  'summary',
  'title',
]);

function actionLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (letter) => letter.toUpperCase());
}

function primitive(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

function ApprovalDetail({ approval, canDecide }: { approval: Approval; canDecide: boolean }) {
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [note, setNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const decideMutation = useMutation({
    mutationFn: (kind: 'approve' | 'reject') =>
      api.postData<Approval>(
        organizationPath(organizationId, `/approvals/${approval.id}/${kind}`),
        kind === 'reject' ? { note: note.trim() } : { note: note.trim() || undefined },
      ),
    onSuccess: (_, kind) => {
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['approval', organizationId, approval.id] });
      void queryClient.invalidateQueries({ queryKey: ['ticket'] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['ai-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
      setDecision(null);
      setConfirmOpen(false);
      setNote('');
      toast.success(kind === 'approve' ? 'Action approved' : 'Action rejected', {
        description:
          kind === 'approve'
            ? 'The execution was recorded against the run and ticket. External systems are not connected in this environment.'
            : 'The proposal is closed and the AI run will respect the decision.',
      });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const action = approval.proposedAction ?? {};
  const amount = approvalAmount(approval);
  const orderNumber = approvalOrderNumber(approval);
  const customerMessage = approvalCustomerMessage(approval);
  const extraEntries = Object.entries(action).filter(([key]) => !HIDDEN_ACTION_KEYS.has(key));
  const pending = approval.status === 'PENDING';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-5 pb-5 sm:px-7">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge meta={APPROVAL_STATUS_META[approval.status]} />
          <StatusBadge meta={RISK_META[approval.risk]} />
          <Badge tone="neutral" dot={false}>
            {APPROVAL_TYPE_LABELS[approval.type]}
          </Badge>
          <span className="font-mono text-[10px] text-ink-tertiary">
            Requested {formatRelative(approval.requestedAt)}
          </span>
        </div>

        <h2 className="mt-3 text-[24px] leading-tight font-semibold tracking-[-0.035em] text-ink">
          {approval.title}
        </h2>
        {approval.description ? (
          <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
            {approval.description}
          </p>
        ) : null}

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-card border border-border bg-surface-raised p-3.5">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Amount at stake
            </p>
            <p className="data-number mt-1.5 text-xl font-medium">
              {amount === null ? '—' : formatCurrency(amount, approvalCurrency(approval))}
            </p>
          </div>
          <div className="rounded-card border border-border bg-surface-raised p-3.5">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Order
            </p>
            <p className="mt-1.5 text-[15px] font-medium">{orderNumber ?? '—'}</p>
          </div>
          <div className="rounded-card border border-border bg-surface-raised p-3.5">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Expires
            </p>
            <p className="mt-1.5 text-[13px] font-medium">
              {approval.expiresAt ? formatDateTime(approval.expiresAt) : 'No expiry'}
            </p>
          </div>
        </div>

        <section className="mt-5 rounded-card border border-border bg-surface-raised p-4">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Gavel className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            Proposed action
          </h3>
          <dl className="mt-3 divide-y divide-border/70">
            {orderNumber ? (
              <div className="flex items-start justify-between gap-4 py-2 first:pt-0">
                <dt className="text-[11.5px] text-ink-tertiary">Order number</dt>
                <dd className="font-mono text-[11.5px] text-ink">{orderNumber}</dd>
              </div>
            ) : null}
            {amount !== null ? (
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="text-[11.5px] text-ink-tertiary">Amount</dt>
                <dd className="font-mono text-[11.5px] text-ink">
                  {formatCurrency(amount, approvalCurrency(approval))}
                </dd>
              </div>
            ) : null}
            {typeof action.reason === 'string' ? (
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="shrink-0 text-[11.5px] text-ink-tertiary">Reason</dt>
                <dd className="max-w-[70%] text-right text-[11.5px] leading-relaxed text-ink">
                  {action.reason}
                </dd>
              </div>
            ) : null}
            {typeof action.summary === 'string' ? (
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="shrink-0 text-[11.5px] text-ink-tertiary">Summary</dt>
                <dd className="max-w-[70%] text-right text-[11.5px] leading-relaxed text-ink">
                  {action.summary}
                </dd>
              </div>
            ) : null}
            {extraEntries.map(([key, value]) => {
              const simple = primitive(value);
              if (simple === null) return null;
              return (
                <div key={key} className="flex items-start justify-between gap-4 py-2">
                  <dt className="text-[11.5px] text-ink-tertiary">{actionLabel(key)}</dt>
                  <dd className="max-w-[65%] text-right text-[11.5px] break-words text-ink">
                    {simple}
                  </dd>
                </div>
              );
            })}
          </dl>
          {customerMessage ? (
            <div className="mt-3 rounded-xl border border-border bg-surface-inset/55 p-3">
              <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                Customer message
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed whitespace-pre-wrap text-ink-secondary">
                {customerMessage}
              </p>
            </div>
          ) : null}
          <JsonBlock
            value={approval.proposedAction}
            label="Proposed action payload"
            className="mt-3"
          />
        </section>

        {approval.evidence?.length ? (
          <section className="mt-4 rounded-card border border-border bg-surface-raised p-4">
            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Sparkles className="size-3.5 text-ink-tertiary" aria-hidden="true" />
              Evidence
              <span className="font-mono text-[9.5px] font-normal text-ink-tertiary">
                {approval.evidence.length}
              </span>
            </h3>
            <ol className="mt-3 space-y-2.5">
              {approval.evidence.map((item, index) => {
                const record =
                  item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
                const title = record
                  ? primitive(record.title ?? record.source ?? record.type ?? record.label)
                  : null;
                const excerpt = record
                  ? primitive(record.excerpt ?? record.content ?? record.summary ?? record.note)
                  : primitive(item);
                return (
                  <li key={index} className="flex gap-3 border-l border-border-strong pl-3">
                    <span className="font-mono text-[9.5px] text-ink-tertiary">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      {title ? <p className="text-[11.5px] font-medium text-ink">{title}</p> : null}
                      {excerpt ? (
                        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-secondary">
                          {excerpt}
                        </p>
                      ) : (
                        <JsonBlock value={item} label="Evidence item" />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : null}

        <section className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-border bg-surface-raised p-4">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Ticket
            </p>
            <Link
              href={`/tickets/${approval.ticket.id}`}
              className="focus-ring mt-1.5 inline-flex items-start gap-1 rounded-sm text-[12.5px] font-medium text-ink hover:underline"
            >
              #{approval.ticket.number} {approval.ticket.subject}
              <ArrowUpRight
                className="mt-0.5 size-3 shrink-0 text-ink-tertiary"
                aria-hidden="true"
              />
            </Link>
            <div className="mt-2 flex items-center gap-2">
              <StatusBadge
                meta={TICKET_STATUS_META[approval.ticket.status]}
                className="h-5 px-2 text-[9px]"
              />
              <span className="text-[10.5px] text-ink-tertiary">
                {approval.ticket.customer.name}
              </span>
            </div>
          </div>
          <div className="rounded-card border border-border bg-surface-raised p-4">
            <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
              Decision
            </p>
            {approval.decidedBy ? (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <Avatar name={approval.decidedBy.name} size="xs" />
                  <span className="text-[12px] font-medium text-ink">
                    {approval.decidedBy.name}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[9.5px] text-ink-tertiary">
                  {approval.decidedAt ? formatDateTime(approval.decidedAt) : '—'}
                </p>
                {approval.decisionNote ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-secondary">
                    “{approval.decisionNote}”
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-secondary">
                {pending
                  ? 'Waiting for a named reviewer. Nothing has been executed.'
                  : 'No decision recorded.'}
              </p>
            )}
          </div>
        </section>

        {approval.executionResult ? (
          <section className="mt-4 rounded-card border border-success/25 bg-success-soft/60 p-4">
            <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-success">
              <Check className="size-3.5" aria-hidden="true" />
              Execution recorded
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-success/80">
              VirtuaOps recorded this action internally. External provider execution is not
              connected in this environment.
            </p>
            <JsonBlock value={approval.executionResult} label="Execution result" className="mt-3" />
          </section>
        ) : null}

        {approval.executionError ? (
          <div className="mt-4 flex items-start gap-2 rounded-card border border-danger/25 bg-danger-soft px-3.5 py-3 text-[11.5px] leading-relaxed text-danger">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {approval.executionError}
          </div>
        ) : null}

        {pending && canDecide ? (
          <section className="mt-5 rounded-card border border-ink/10 bg-ink p-4 text-surface">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
              <div>
                <p className="text-[12.5px] font-medium">A person must decide</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-surface/55">
                  Approving records the action against this run and ticket. Rejecting closes the
                  proposal with your reason. Neither can be undone.
                </p>
              </div>
            </div>

            {decision === null ? (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button
                  variant="signal"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setDecision('approve');
                    setNote('');
                  }}
                >
                  <Check aria-hidden="true" />
                  Approve action
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 border-surface/25 text-surface hover:border-surface hover:bg-white/10"
                  onClick={() => {
                    setDecision('reject');
                    setNote('');
                  }}
                >
                  <X aria-hidden="true" />
                  Reject
                </Button>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-surface p-3 text-ink">
                <p className="text-[12px] font-medium">
                  {decision === 'approve' ? 'Confirm approval' : 'Reject this proposal'}
                </p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-secondary">
                  {decision === 'approve'
                    ? 'You can add a note for the audit trail. The execution will be recorded immediately.'
                    : 'Explain why this should not proceed. The reason is required and audited.'}
                </p>
                <Label htmlFor="decision-note" className="mt-3">
                  {decision === 'approve' ? 'Decision note (optional)' : 'Rejection reason'}
                </Label>
                <Textarea
                  id="decision-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  placeholder={
                    decision === 'approve'
                      ? 'Checked the order and policy; approve the reshipment.'
                      : 'Policy does not allow this amount for the order age.'
                  }
                  className="min-h-20 text-[12px]"
                />
                <div className="mt-3 flex items-center justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setDecision(null)}>
                    Cancel
                  </Button>
                  {decision === 'approve' ? (
                    <Button variant="signal" size="sm" onClick={() => setConfirmOpen(true)}>
                      Continue
                    </Button>
                  ) : (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={decideMutation.isPending}
                      disabled={note.trim().length < 3}
                      onClick={() => decideMutation.mutate('reject')}
                    >
                      Reject proposal
                    </Button>
                  )}
                </div>
              </div>
            )}
          </section>
        ) : null}

        {approval.run ? (
          <section className="mt-4 rounded-card border border-border bg-surface-raised p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Sparkles className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Investigation
              </h3>
              <Link
                href={`/ai-runs?focus=${approval.run.id}`}
                className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium text-ink-secondary hover:bg-surface-inset hover:text-ink"
              >
                Open run
                <ArrowUpRight className="size-2.5" aria-hidden="true" />
              </Link>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-ink-tertiary">
              <span className="font-mono">
                {(approval.run.model ?? 'unknown').replace('nvidia/', '')}
              </span>
              <span aria-hidden="true">·</span>
              <span>Step {approval.run.currentStep ?? '—'}</span>
              {approval.run.completedAt ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Completed {formatRelative(approval.run.completedAt)}</span>
                </>
              ) : null}
            </div>
            {approval.run.toolExecutions?.length ? (
              <ul className="mt-3 space-y-1.5">
                {approval.run.toolExecutions.map((tool) => (
                  <li
                    key={tool.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-surface-inset/55 px-2.5 py-1.5"
                  >
                    <span className="truncate font-mono text-[10px] text-ink">{tool.toolName}</span>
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
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <div className="mt-4 flex items-start gap-2 rounded-xl bg-surface-inset/60 px-3 py-2.5">
          <IndianRupee className="mt-0.5 size-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
          <p className="text-[10.5px] leading-relaxed text-ink-tertiary">
            Approval decisions are append-only audit events. Execution is internal in this
            environment; no payment processor or carrier API is contacted.
          </p>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent size="sm">
          <DialogTitle>Approve this action?</DialogTitle>
          <DialogDescription>
            You are approving “{approval.title}” for {approval.ticket.customer.name}. The decision
            and execution result will be recorded permanently.
          </DialogDescription>
          <div className="mt-4 rounded-xl border border-border bg-surface-inset/60 p-3 text-[11.5px] leading-relaxed text-ink-secondary">
            {amount !== null ? (
              <p className="font-mono text-[12px] text-ink">
                {formatCurrency(amount, approvalCurrency(approval))}
              </p>
            ) : null}
            <p className="mt-1">{approval.description ?? 'No additional description.'}</p>
          </div>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="signal"
              loading={decideMutation.isPending}
              onClick={() => decideMutation.mutate('approve')}
            >
              <Check aria-hidden="true" />
              Confirm approval
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ApprovalSheet({
  approvalId,
  open,
  onOpenChange,
}: {
  approvalId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { organizationId, can } = useWorkspace();
  const query = useQuery({
    queryKey: ['approval', organizationId, approvalId],
    queryFn: () =>
      api.getData<Approval>(organizationPath(organizationId, `/approvals/${approvalId}`)),
    enabled: open && Boolean(organizationId && approvalId),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-[720px]" className="p-0">
        <DialogTitle className="sr-only">Approval detail</DialogTitle>
        <DialogDescription className="sr-only">
          Review the proposed action, evidence and decision history, then approve or reject.
        </DialogDescription>
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
            Human decision
          </p>
          <p className="mt-1 text-[13px] font-medium text-ink">Consequential action review</p>
        </div>
        {query.isLoading ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : query.isError || !query.data ? (
          <div className="p-6">
            <p className="text-[13px] text-danger">This approval could not load.</p>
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
          <ApprovalDetail approval={query.data} canDecide={can('approvals:decide')} />
        )}
      </SheetContent>
    </Dialog>
  );
}
