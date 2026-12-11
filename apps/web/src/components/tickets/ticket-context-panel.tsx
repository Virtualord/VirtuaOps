'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Bot,
  Building2,
  CalendarDays,
  ExternalLink,
  Mail,
  Package,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  multiplyMoney,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type TicketCategory,
  type TicketPriority,
} from '@virtuaops/shared';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatCurrency, formatDate, formatRelative } from '@/lib/format';
import {
  AI_RUN_STATUS_META,
  APPROVAL_STATUS_META,
  ORDER_STATUS_META,
  SHIPMENT_STATUS_META,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_META,
  CUSTOMER_STATUS_META,
} from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Membership, TicketDetail } from '@/lib/types';
import { StatusBadge, Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/cn';

function PanelSection({
  title,
  icon,
  children,
  className,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('border-b border-border px-4 py-4 last:border-b-0', className)}>
      <h3 className="mb-2.5 flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-ink-tertiary uppercase">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

export function TicketContextPanel({ ticket }: { ticket: TicketDetail }) {
  const { organizationId, can } = useWorkspace();
  const queryClient = useQueryClient();
  const [priority, setPriority] = useState<TicketPriority>(ticket.priority);
  const [category, setCategory] = useState<TicketCategory>(ticket.category);

  useEffect(() => {
    setPriority(ticket.priority);
    setCategory(ticket.category);
  }, [ticket.priority, ticket.category, ticket.version]);

  const membersQuery = useQuery({
    queryKey: ['members', organizationId],
    queryFn: () => api.getData<Membership[]>(organizationPath(organizationId, '/members')),
    enabled: Boolean(organizationId),
    staleTime: 60_000,
  });

  const assignMutation = useMutation({
    mutationFn: (assigneeId: string | null) =>
      api.postData(organizationPath(organizationId, `/tickets/${ticket.id}/assign`), {
        assigneeId,
        version: ticket.version,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticket.id] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      toast.success('Assignee updated');
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticket.id] });
    },
  });

  const propertiesMutation = useMutation({
    mutationFn: () =>
      api.patchData(organizationPath(organizationId, `/tickets/${ticket.id}`), {
        priority,
        category,
        version: ticket.version,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticket.id] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      toast.success('Ticket properties saved');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const propertiesDirty = priority !== ticket.priority || category !== ticket.category;
  const order = ticket.order;
  const latestRun = ticket.aiRuns[0];

  return (
    <aside className="flex flex-col overflow-hidden rounded-panel border border-border bg-surface">
      <PanelSection title="Customer" icon={<UserRound className="size-3" aria-hidden="true" />}>
        <div className="flex items-start gap-3">
          <Avatar name={ticket.customer.name} size="md" />
          <div className="min-w-0 flex-1">
            <Link
              href={`/customers?focus=${ticket.customer.id}`}
              className="focus-ring block truncate rounded-sm text-[13px] font-semibold text-ink hover:underline"
            >
              {ticket.customer.name}
            </Link>
            {ticket.customer.company ? (
              <p className="flex items-center gap-1 truncate text-[11px] text-ink-tertiary">
                <Building2 className="size-2.5 shrink-0" aria-hidden="true" />
                {ticket.customer.company}
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge
                meta={CUSTOMER_STATUS_META[ticket.customer.status]}
                className="h-5 px-2 text-[9px]"
              />
              <a
                href={`mailto:${ticket.customer.email}`}
                className="focus-ring inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] text-ink-secondary hover:bg-surface-inset hover:text-ink"
              >
                <Mail className="size-2.5" aria-hidden="true" />
                Email
              </a>
            </div>
          </div>
        </div>
      </PanelSection>

      {order ? (
        <PanelSection title="Order" icon={<Package className="size-3" aria-hidden="true" />}>
          <Link
            href={`/orders?focus=${order.id}`}
            className="focus-ring group flex items-start justify-between gap-2 rounded-sm"
          >
            <span>
              <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink group-hover:underline">
                {order.orderNumber}
                <ArrowUpRight className="size-3 text-ink-tertiary" aria-hidden="true" />
              </span>
              <span className="mt-0.5 block font-mono text-[11px] text-ink-secondary">
                {formatCurrency(order.total, order.currency)}
              </span>
            </span>
            <StatusBadge meta={ORDER_STATUS_META[order.status]} className="h-5 px-2 text-[9px]" />
          </Link>
          {order.items?.length ? (
            <ul className="mt-2.5 space-y-1 border-t border-border/70 pt-2.5">
              {order.items.slice(0, 4).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="min-w-0 truncate text-ink-secondary">
                    {item.quantity} × {item.nameSnapshot}
                  </span>
                  <span className="shrink-0 font-mono text-ink-tertiary">
                    {formatCurrency(multiplyMoney(item.unitPrice, item.quantity), order.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {order.shipments?.length ? (
            <div className="mt-3 rounded-xl border border-border bg-surface-inset/50 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-secondary">
                  <Truck className="size-3" aria-hidden="true" />
                  {order.shipments[0]?.carrier}
                </span>
                {order.shipments[0] ? (
                  <StatusBadge
                    meta={SHIPMENT_STATUS_META[order.shipments[0].status]}
                    className="h-5 px-2 text-[9px]"
                  />
                ) : null}
              </div>
              <p className="mt-1 truncate font-mono text-[9.5px] text-ink-tertiary">
                {order.shipments[0]?.trackingNumber}
              </p>
              {order.shipments[0]?.lastLocation ? (
                <p className="mt-1 text-[10px] text-ink-secondary">
                  {order.shipments[0].lastLocation}
                </p>
              ) : null}
            </div>
          ) : null}
        </PanelSection>
      ) : (
        <PanelSection title="Order" icon={<Package className="size-3" aria-hidden="true" />}>
          <p className="text-[11.5px] leading-relaxed text-ink-tertiary">
            No order linked. Link one from the ticket properties when the request concerns a
            purchase.
          </p>
        </PanelSection>
      )}

      <PanelSection
        title="AI investigation"
        icon={<Sparkles className="size-3" aria-hidden="true" />}
      >
        {latestRun ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Badge tone={AI_RUN_STATUS_META[latestRun.status].tone}>
                {AI_RUN_STATUS_META[latestRun.status].label}
              </Badge>
              <Link
                href={`/ai-runs?focus=${latestRun.id}`}
                className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium text-ink-secondary hover:bg-surface-inset hover:text-ink"
              >
                Ledger
                <ExternalLink className="size-2.5" aria-hidden="true" />
              </Link>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-[10.5px]">
              <div>
                <dt className="text-ink-tertiary">Step</dt>
                <dd className="mt-0.5 truncate font-medium text-ink">
                  {(latestRun.currentStep ?? 'queued').replaceAll('_', ' ')}
                </dd>
              </div>
              <div>
                <dt className="text-ink-tertiary">Model</dt>
                <dd className="mt-0.5 truncate font-mono text-[9.5px] text-ink">
                  {(latestRun.model ?? 'unknown').replace('nvidia/', '')}
                </dd>
              </div>
              <div>
                <dt className="text-ink-tertiary">Tools</dt>
                <dd className="mt-0.5 font-mono text-ink">
                  {latestRun.toolExecutions?.length ?? 0}
                </dd>
              </div>
              <div>
                <dt className="text-ink-tertiary">Started</dt>
                <dd className="mt-0.5 text-ink">{formatRelative(latestRun.createdAt)}</dd>
              </div>
            </dl>
            {latestRun.error ? (
              <p className="rounded-lg bg-danger-soft px-2.5 py-2 text-[10.5px] leading-relaxed text-danger">
                {latestRun.error}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-ink-tertiary">
            No investigation has run for this ticket yet.
          </p>
        )}
      </PanelSection>

      <PanelSection title="Approvals" icon={<ShieldCheck className="size-3" aria-hidden="true" />}>
        {ticket.approvals.length === 0 ? (
          <p className="text-[11.5px] leading-relaxed text-ink-tertiary">
            No consequential action has been proposed.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {ticket.approvals.map((approval) => (
              <li key={approval.id}>
                <Link
                  href={`/approvals?focus=${approval.id}`}
                  className="focus-ring block rounded-xl border border-border px-2.5 py-2 transition-colors hover:bg-surface-inset"
                >
                  <span className="block truncate text-[11.5px] font-medium text-ink">
                    {approval.title}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5">
                    <StatusBadge
                      meta={APPROVAL_STATUS_META[approval.status]}
                      className="h-5 px-2 text-[9px]"
                    />
                    <span className="font-mono text-[9px] text-ink-tertiary">
                      {formatRelative(approval.requestedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>

      {can('tickets:assign') || can('tickets:write') ? (
        <PanelSection title="Ticket controls" icon={<Bot className="size-3" aria-hidden="true" />}>
          <div className="space-y-3">
            {can('tickets:assign') ? (
              <div>
                <Label htmlFor="ticket-assignee">Assignee</Label>
                <Select
                  id="ticket-assignee"
                  value={ticket.assigneeId ?? ''}
                  onChange={(event) => assignMutation.mutate(event.target.value || null)}
                  disabled={assignMutation.isPending}
                  className="h-9 w-full"
                >
                  <option value="">Unassigned</option>
                  {(membersQuery.data ?? [])
                    .filter((member) => member.status === 'ACTIVE')
                    .map((member) => (
                      <option key={member.user.id} value={member.user.id}>
                        {member.user.name}
                      </option>
                    ))}
                </Select>
              </div>
            ) : null}
            {can('tickets:write') ? (
              <>
                <div>
                  <Label htmlFor="ticket-priority-edit">Priority</Label>
                  <Select
                    id="ticket-priority-edit"
                    value={priority}
                    onChange={(event) => setPriority(event.target.value as TicketPriority)}
                    className="h-9 w-full"
                  >
                    {TICKET_PRIORITIES.map((value) => (
                      <option key={value} value={value}>
                        {TICKET_PRIORITY_META[value].label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="ticket-category-edit">Category</Label>
                  <Select
                    id="ticket-category-edit"
                    value={category}
                    onChange={(event) => setCategory(event.target.value as TicketCategory)}
                    className="h-9 w-full"
                  >
                    {TICKET_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {TICKET_CATEGORY_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={!propertiesDirty}
                  loading={propertiesMutation.isPending}
                  onClick={() => propertiesMutation.mutate()}
                >
                  Save properties
                </Button>
              </>
            ) : null}
            <dl className="space-y-1.5 border-t border-border pt-2.5 text-[10px] text-ink-tertiary">
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1">
                  <CalendarDays className="size-2.5" aria-hidden="true" />
                  Opened
                </dt>
                <dd>{formatDate(ticket.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt>Version</dt>
                <dd className="font-mono">v{ticket.version}</dd>
              </div>
            </dl>
          </div>
        </PanelSection>
      ) : null}
    </aside>
  );
}
