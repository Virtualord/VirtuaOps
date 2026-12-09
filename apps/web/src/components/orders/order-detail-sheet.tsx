'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, MapPin, Package, Ticket, Truck, Wallet } from 'lucide-react';
import { formatAddressLines, multiplyMoney } from '@virtuaops/shared';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import {
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
  SHIPMENT_STATUS_META,
  TICKET_STATUS_META,
} from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { OrderDetail } from '@/lib/types';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';

export function OrderDetailSheet({
  orderId,
  open,
  onOpenChange,
}: {
  orderId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { organizationId } = useWorkspace();
  const query = useQuery({
    queryKey: ['order', organizationId, orderId],
    queryFn: () => api.getData<OrderDetail>(organizationPath(organizationId, `/orders/${orderId}`)),
    enabled: open && Boolean(organizationId && orderId),
  });
  const order = query.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-[620px]" className="p-0">
        <DialogTitle className="sr-only">Order detail</DialogTitle>
        <DialogDescription className="sr-only">
          Order items, shipping address, payment, GST invoice, shipments and linked tickets.
        </DialogDescription>
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
            Order ledger
          </p>
          <p className="mt-1 text-[13px] font-medium text-ink">Fulfilment and support context</p>
        </div>

        {query.isLoading ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : query.isError || !order ? (
          <div className="p-6">
            <p className="text-[13px] text-danger">This order could not load.</p>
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
              <div>
                <h2 className="font-mono text-[22px] font-medium tracking-[-0.03em] text-ink">
                  {order.orderNumber}
                </h2>
                <p className="mt-1 text-[11.5px] text-ink-secondary">
                  Placed {formatDate(order.placedAt)}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <StatusBadge meta={ORDER_STATUS_META[order.status]} />
                  <span className="data-number text-[14px] font-medium text-ink">
                    {formatCurrency(order.total, order.currency)}
                  </span>
                </div>
              </div>
              <Link
                href={`/customers?focus=${order.customer.id}`}
                className="focus-ring rounded-card border border-border bg-surface-raised px-3 py-2 text-[11.5px] transition-colors hover:border-border-strong"
              >
                <span className="flex items-center gap-1.5 font-medium text-ink">
                  {order.customer.name}
                  <ArrowUpRight className="size-3 text-ink-tertiary" aria-hidden="true" />
                </span>
                <span className="mt-0.5 block text-[10px] text-ink-tertiary">
                  {order.customer.email}
                </span>
              </Link>
            </div>

            <section>
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Package className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Items
                <span className="font-mono text-[9.5px] font-normal text-ink-tertiary">
                  {order.items.length}
                </span>
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface-raised">
                {order.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-ink">
                        {item.nameSnapshot}
                      </p>
                      <p className="font-mono text-[9.5px] text-ink-tertiary">
                        {item.skuSnapshot} · {item.quantity} ×{' '}
                        {formatCurrency(item.unitPrice, order.currency)}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-ink">
                      {formatCurrency(multiplyMoney(item.unitPrice, item.quantity), order.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-card border border-border bg-surface-raised p-3.5">
                <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                  <MapPin className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                  Shipping address
                </h3>
                <address className="mt-2 text-[11.5px] leading-relaxed text-ink-secondary not-italic">
                  {formatAddressLines(order.shippingAddress).map((line, index) => (
                    <span key={`${line}-${index}`} className="block">
                      {line}
                    </span>
                  ))}
                </address>
              </div>
              {order.notes ? (
                <div className="rounded-card border border-border bg-surface-raised p-3.5">
                  <h3 className="text-[12px] font-semibold text-ink">Order notes</h3>
                  <p className="mt-2 text-[11.5px] leading-relaxed whitespace-pre-wrap text-ink-secondary">
                    {order.notes}
                  </p>
                </div>
              ) : null}
            </section>

            <section>
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Wallet className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Payment &amp; GST invoice
              </h3>
              <div className="mt-2 rounded-card border border-border bg-surface-raised p-3.5">
                {order.payments.length === 0 ? (
                  <p className="text-[11.5px] text-ink-secondary">
                    No payment record is attached to this order.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {order.payments.map((payment) => (
                      <li
                        key={payment.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2 last:border-0 last:pb-0"
                      >
                        <span>
                          <span className="block text-[11.5px] font-medium text-ink">
                            {PAYMENT_METHOD_LABELS[payment.method]} ·{' '}
                            {formatCurrency(payment.amount, payment.currency)}
                          </span>
                          <span className="mt-0.5 block font-mono text-[9.5px] text-ink-tertiary">
                            {payment.reference}
                            {payment.paidAt ? ` · ${formatDate(payment.paidAt)}` : ''}
                            {payment.refundedAmount
                              ? ` · ${formatCurrency(payment.refundedAmount, payment.currency)} refunded`
                              : ''}
                          </span>
                        </span>
                        <StatusBadge meta={PAYMENT_STATUS_META[payment.status]} />
                      </li>
                    ))}
                  </ul>
                )}

                {order.invoice ? (
                  <div className="mt-3 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-medium text-ink">
                        {order.invoice.invoiceNumber}
                      </span>
                      <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[9px] font-medium text-warning">
                        {order.invoice.notice}
                      </span>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[10.5px]">
                      <dt className="text-ink-tertiary">Place of supply</dt>
                      <dd className="text-right text-ink-secondary">
                        {order.invoice.placeOfSupply}
                      </dd>
                      <dt className="text-ink-tertiary">Taxable value</dt>
                      <dd className="text-right font-mono text-ink-secondary">
                        {formatCurrency(order.invoice.taxableAmount, order.invoice.currency)}
                      </dd>
                      {Number(order.invoice.igst) > 0 ? (
                        <>
                          <dt className="text-ink-tertiary">IGST</dt>
                          <dd className="text-right font-mono text-ink-secondary">
                            {formatCurrency(order.invoice.igst, order.invoice.currency)}
                          </dd>
                        </>
                      ) : (
                        <>
                          <dt className="text-ink-tertiary">CGST</dt>
                          <dd className="text-right font-mono text-ink-secondary">
                            {formatCurrency(order.invoice.cgst, order.invoice.currency)}
                          </dd>
                          <dt className="text-ink-tertiary">SGST</dt>
                          <dd className="text-right font-mono text-ink-secondary">
                            {formatCurrency(order.invoice.sgst, order.invoice.currency)}
                          </dd>
                        </>
                      )}
                      <dt className="text-ink-tertiary">Invoice total</dt>
                      <dd className="text-right font-mono font-medium text-ink">
                        {formatCurrency(order.invoice.totalAmount, order.invoice.currency)}
                      </dd>
                    </dl>
                    {order.invoice.gstin ? (
                      <p className="mt-2 font-mono text-[9px] text-ink-tertiary">
                        {order.invoice.gstin}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>

            <section>
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Truck className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Shipments
                <span className="font-mono text-[9.5px] font-normal text-ink-tertiary">
                  {order.shipments.length}
                </span>
              </h3>
              {order.shipments.length === 0 ? (
                <p className="mt-2 rounded-xl bg-surface-inset/60 px-3 py-3 text-[11.5px] text-ink-secondary">
                  No shipment has been created for this order.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {order.shipments.map((shipment) => (
                    <li
                      key={shipment.id}
                      className="rounded-card border border-border bg-surface-raised p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-ink">{shipment.carrier}</span>
                        <StatusBadge meta={SHIPMENT_STATUS_META[shipment.status]} />
                      </div>
                      <p className="mt-0.5 font-mono text-[9.5px] text-ink-tertiary">
                        {shipment.trackingNumber}
                      </p>
                      {shipment.estimatedDeliveryAt ? (
                        <p className="mt-1 text-[10.5px] text-ink-secondary">
                          Estimated delivery {formatDate(shipment.estimatedDeliveryAt)}
                        </p>
                      ) : null}
                      {shipment.events?.length ? (
                        <ol className="mt-2 space-y-1 border-t border-border/70 pt-2">
                          {shipment.events.slice(-5).map((event, index) => (
                            <li
                              key={index}
                              className="flex items-start justify-between gap-3 text-[10px]"
                            >
                              <span className="min-w-0 text-ink-secondary">
                                {event.description ??
                                  event.label ??
                                  event.status ??
                                  'Shipment update'}
                                {event.location ? ` · ${event.location}` : ''}
                              </span>
                              {event.at ? (
                                <span className="shrink-0 font-mono text-[9px] text-ink-tertiary">
                                  {formatDateTime(event.at)}
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Ticket className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                Linked tickets
                <span className="font-mono text-[9.5px] font-normal text-ink-tertiary">
                  {order.tickets.length}
                </span>
              </h3>
              {order.tickets.length === 0 ? (
                <p className="mt-2 rounded-xl bg-surface-inset/60 px-3 py-3 text-[11.5px] text-ink-secondary">
                  No support conversation references this order yet.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface-raised">
                  {order.tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="focus-ring flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-surface-inset"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[11.5px] font-medium text-ink">
                            #{ticket.number} {ticket.subject}
                          </span>
                          <span className="block text-[9.5px] text-ink-tertiary">
                            {formatDate(ticket.createdAt)}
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
