'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RefreshCw, ShieldAlert, Sparkles, UserRound, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { TICKET_STATUSES, canTransitionTicket, type TicketStatus } from '@virtuaops/shared';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { isOverdue } from '@/lib/domain';
import { AI_RUN_STATUS_META, TICKET_PRIORITY_META, TICKET_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { TicketDetail } from '@/lib/types';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { TicketQueue } from '@/components/tickets/ticket-queue';
import { TicketConversation } from '@/components/tickets/ticket-conversation';
import { TicketContextPanel } from '@/components/tickets/ticket-context-panel';
import { cn } from '@/lib/cn';

function TicketSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading ticket">
      <Skeleton className="h-24 rounded-panel" />
      <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)_330px]">
        <Skeleton className="hidden h-[600px] rounded-panel xl:block" />
        <Skeleton className="h-[600px] rounded-panel" />
        <Skeleton className="h-[600px] rounded-panel" />
      </div>
    </div>
  );
}

export default function TicketDetailPage() {
  const params = useParams<{ ticketId: string }>();
  const ticketId = typeof params.ticketId === 'string' ? params.ticketId : '';
  const { organizationId, can } = useWorkspace();
  const queryClient = useQueryClient();

  const ticketQuery = useQuery({
    queryKey: ['ticket', organizationId, ticketId],
    queryFn: () =>
      api.getData<TicketDetail>(organizationPath(organizationId, `/tickets/${ticketId}`)),
    enabled: Boolean(organizationId && ticketId),
  });

  const statusMutation = useMutation({
    mutationFn: (status: TicketStatus) =>
      api.postData<TicketDetail & { version: number }>(
        organizationPath(organizationId, `/tickets/${ticketId}/status`),
        { status, version: ticketQuery.data?.version },
      ),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticketId] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      toast.success(`Ticket moved to ${TICKET_STATUS_META[updated.status].label.toLowerCase()}`);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      void ticketQuery.refetch();
    },
  });

  const investigateMutation = useMutation({
    mutationFn: () =>
      api.postData<{ id: string }>(
        organizationPath(organizationId, `/tickets/${ticketId}/investigate`),
        {
          force: false,
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticketId] });
      void queryClient.invalidateQueries({ queryKey: ['ai-runs'] });
      toast.success('Investigation queued', {
        description: 'The durable workflow will move through evidence, policy and proposal.',
      });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (ticketQuery.isLoading) return <TicketSkeleton />;
  if (ticketQuery.isError || !ticketQuery.data) {
    return (
      <ErrorState
        error={ticketQuery.error ?? new Error('This ticket is not available in your workspace.')}
        title="The ticket could not load"
        onRetry={() => void ticketQuery.refetch()}
      />
    );
  }

  const ticket = ticketQuery.data;
  const activeRun = ticket.aiRuns.find((run) =>
    ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'].includes(run.status),
  );
  const statusOptions = TICKET_STATUSES.filter(
    (status) => status === ticket.status || canTransitionTicket(ticket.status, status),
  );
  const overdue = isOverdue(ticket);

  return (
    <div className="space-y-3">
      <div className="card p-4 lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/tickets"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-[11.5px] font-medium text-ink-secondary transition-colors hover:bg-surface-inset hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Queue
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {can('tickets:write') ? (
              <label className="flex items-center gap-2">
                <span className="sr-only">Ticket status</span>
                <Select
                  value={ticket.status}
                  onChange={(event) => {
                    const next = event.target.value as TicketStatus;
                    if (next !== ticket.status) statusMutation.mutate(next);
                  }}
                  disabled={statusMutation.isPending || statusOptions.length <= 1}
                  className="h-9 min-w-36"
                  aria-label="Change ticket status"
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {TICKET_STATUS_META[status].label}
                    </option>
                  ))}
                </Select>
              </label>
            ) : (
              <StatusBadge meta={TICKET_STATUS_META[ticket.status]} />
            )}
            {can('ai:run') && ticket.status !== 'CLOSED' ? (
              <Button
                size="sm"
                variant="signal"
                onClick={() => investigateMutation.mutate()}
                loading={investigateMutation.isPending}
                disabled={Boolean(activeRun)}
                title={
                  activeRun
                    ? 'An investigation is already active for this ticket'
                    : 'Queue a new evidence-backed investigation'
                }
              >
                <Sparkles aria-hidden="true" />
                {activeRun ? 'Investigating' : 'Investigate'}
              </Button>
            ) : null}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Refresh ticket"
              onClick={() => void ticketQuery.refetch()}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-ink-tertiary">#{ticket.number}</span>
              <StatusBadge meta={TICKET_STATUS_META[ticket.status]} />
              <StatusBadge meta={TICKET_PRIORITY_META[ticket.priority]} />
              {overdue ? (
                <Badge tone="danger" dot={false} className="gap-1">
                  <Clock className="size-2.5" aria-hidden="true" />
                  SLA overdue
                </Badge>
              ) : null}
              {activeRun ? (
                <Badge tone={AI_RUN_STATUS_META[activeRun.status].tone}>
                  {AI_RUN_STATUS_META[activeRun.status].label}
                </Badge>
              ) : null}
            </div>
            <h1 className="max-w-3xl text-[clamp(1.35rem,2.2vw,1.9rem)] leading-tight font-semibold tracking-[-0.035em] text-ink">
              {ticket.subject}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-tertiary">
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-3" aria-hidden="true" />
                {ticket.customer.name}
              </span>
              <span aria-hidden="true">·</span>
              <span>Opened {formatRelative(ticket.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>Updated {formatRelative(ticket.updatedAt)}</span>
              {ticket.slaDueAt ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={cn(overdue && 'text-danger')}
                    title={formatDateTime(ticket.slaDueAt)}
                  >
                    SLA {formatDateTime(ticket.slaDueAt)}
                  </span>
                </>
              ) : null}
              {ticket.assignee ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Assigned to {ticket.assignee.name}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(240px,270px)_minmax(0,1fr)_minmax(290px,330px)]">
        <aside className="card sticky top-20 hidden max-h-[calc(100dvh-120px)] flex-col overflow-hidden xl:flex">
          <div className="flex items-center gap-1.5 border-b border-border px-4 py-3">
            <ShieldAlert className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            <p className="font-mono text-[9px] tracking-[0.12em] text-ink-tertiary uppercase">
              Live queue
            </p>
          </div>
          <TicketQueue compact activeTicketId={ticket.id} className="min-h-0 flex-1" />
        </aside>

        <section className="card overflow-hidden p-0">
          <TicketConversation ticket={ticket} />
        </section>

        <TicketContextPanel ticket={ticket} />
      </div>
    </div>
  );
}
