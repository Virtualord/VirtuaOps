'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Building2, Mail, Pencil, Phone, Plus, Ticket } from 'lucide-react';
import { formatAddressLines, formatIndianPhone } from '@virtuaops/shared';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { CUSTOMER_STATUS_META, ORDER_STATUS_META, TICKET_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { CustomerDetail } from '@/lib/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomerFormDialog } from '@/components/customers/customer-form-dialog';
import { TicketCreateDialog } from '@/components/tickets/ticket-create-dialog';

export function CustomerDetailSheet({
  customerId,
  open,
  onOpenChange,
}: {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { organizationId, can } = useWorkspace();
  const query = useQuery({
    queryKey: ['customer', organizationId, customerId],
    queryFn: () =>
      api.getData<CustomerDetail>(organizationPath(organizationId, `/customers/${customerId}`)),
    enabled: open && Boolean(organizationId && customerId),
  });

  const customer = query.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-[640px]" className="p-0">
        <DialogTitle className="sr-only">Customer detail</DialogTitle>
        <DialogDescription className="sr-only">
          Customer contact details, orders, tickets and relationship notes.
        </DialogDescription>
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
            Customer record
          </p>
          <p className="mt-1 text-[13px] font-medium text-ink">Relationship context</p>
        </div>

        {query.isLoading ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : query.isError || !customer ? (
          <div className="p-6">
            <p className="text-[13px] text-danger">This customer could not load.</p>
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
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Avatar name={customer.name} size="lg" />
                <div>
                  <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                    {customer.name}
                  </h2>
                  {customer.company ? (
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-secondary">
                      <Building2 className="size-3" aria-hidden="true" />
                      {customer.company}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <StatusBadge meta={CUSTOMER_STATUS_META[customer.status]} />
                    {customer.tags.map((tag) => (
                      <Badge key={tag} tone="neutral" dot={false}>
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {can('customers:write') ? (
                  <CustomerFormDialog
                    customer={customer}
                    trigger={
                      <Button variant="outline" size="sm">
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                    }
                    onSaved={() => void query.refetch()}
                  />
                ) : null}
                {can('tickets:write') ? (
                  <TicketCreateDialog
                    defaultCustomerId={customer.id}
                    trigger={
                      <Button size="sm">
                        <Plus aria-hidden="true" />
                        Ticket
                      </Button>
                    }
                  />
                ) : null}
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <a
                href={`mailto:${customer.email}`}
                className="focus-ring flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-[11.5px] text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
              >
                <Mail className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                <span className="truncate">{customer.email}</span>
              </a>
              {customer.phone ? (
                <a
                  href={`tel:${customer.phone}`}
                  className="focus-ring flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-[11.5px] text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                >
                  <Phone className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                  {formatIndianPhone(customer.phone)}
                </a>
              ) : null}
            </div>

            {customer.gstin || customer.address ? (
              <div className="rounded-card border border-border bg-surface-raised p-3.5">
                <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                  Billing identity
                </p>
                {customer.gstin ? (
                  <p className="mt-1.5 font-mono text-[10.5px] text-ink-secondary">
                    {customer.gstin}
                  </p>
                ) : null}
                {customer.address ? (
                  <address className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary not-italic">
                    {formatAddressLines(customer.address).map((line, index) => (
                      <span key={`${line}-${index}`} className="block">
                        {line}
                      </span>
                    ))}
                  </address>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-3 divide-x divide-border rounded-card border border-border bg-surface-raised">
              <div className="px-3 py-3">
                <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                  Lifetime value
                </p>
                <p className="data-number mt-1 text-[15px] text-ink">
                  {formatCurrency(customer.lifetimeValue)}
                </p>
              </div>
              <div className="px-3 py-3">
                <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                  Orders
                </p>
                <p className="data-number mt-1 text-[15px] text-ink">{customer.orders.length}</p>
              </div>
              <div className="px-3 py-3">
                <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                  Tickets
                </p>
                <p className="data-number mt-1 text-[15px] text-ink">{customer.tickets.length}</p>
              </div>
            </div>

            {customer.notes ? (
              <div className="rounded-card border border-border bg-warning-soft/40 p-3.5">
                <p className="font-mono text-[9px] tracking-[0.1em] text-warning uppercase">
                  Relationship notes
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed whitespace-pre-wrap text-ink-secondary">
                  {customer.notes}
                </p>
              </div>
            ) : null}

            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">Recent orders</h3>
                <span className="font-mono text-[9.5px] text-ink-tertiary">
                  {customer.orders.length}
                </span>
              </div>
              {customer.orders.length === 0 ? (
                <p className="mt-2 rounded-xl bg-surface-inset/60 px-3 py-3 text-[11.5px] text-ink-secondary">
                  No orders recorded for this customer.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface-raised">
                  {customer.orders.slice(0, 8).map((order) => (
                    <li key={order.id}>
                      <Link
                        href={`/orders?focus=${order.id}`}
                        className="focus-ring flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-surface-inset"
                      >
                        <span>
                          <span className="block font-mono text-[10.5px] font-medium text-ink">
                            {order.orderNumber}
                          </span>
                          <span className="block text-[9.5px] text-ink-tertiary">
                            {formatDate(order.placedAt)} · {order._count?.items ?? 0} items
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[10.5px] text-ink">
                            {formatCurrency(order.total, order.currency)}
                          </span>
                          <StatusBadge
                            meta={ORDER_STATUS_META[order.status]}
                            className="h-5 px-2 text-[9px]"
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">Recent tickets</h3>
                <span className="font-mono text-[9.5px] text-ink-tertiary">
                  {customer.tickets.length}
                </span>
              </div>
              {customer.tickets.length === 0 ? (
                <p className="mt-2 rounded-xl bg-surface-inset/60 px-3 py-3 text-[11.5px] text-ink-secondary">
                  No support conversations yet.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface-raised">
                  {customer.tickets.slice(0, 8).map((ticket) => (
                    <li key={ticket.id}>
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="focus-ring flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-surface-inset"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Ticket
                            className="size-3 shrink-0 text-ink-tertiary"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-[11.5px] font-medium text-ink">
                              #{ticket.number} {ticket.subject}
                            </span>
                            <span className="block text-[9.5px] text-ink-tertiary">
                              {formatDate(ticket.createdAt)}
                            </span>
                          </span>
                        </span>
                        <StatusBadge
                          meta={TICKET_STATUS_META[ticket.status]}
                          className="h-5 px-2 text-[9px]"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}
