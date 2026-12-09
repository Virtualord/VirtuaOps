'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { addMoney } from '@virtuaops/shared';
import { ArrowUpRight, Package, Search } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { ORDER_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { OrderSummary } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { OrderCreateDialog } from '@/components/orders/order-create-dialog';
import { OrderDetailSheet } from '@/components/orders/order-detail-sheet';

const ORDER_TABS = [
  { value: '', label: 'All' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'SHIPPED', label: 'Shipped' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'REFUNDED', label: 'Refunded' },
];

function OrdersContent() {
  const { organizationId, can } = useWorkspace();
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
    queryKey: ['orders', organizationId, { status, search, page }],
    queryFn: () =>
      api.getList<OrderSummary>(organizationPath(organizationId, '/orders'), {
        status: status || undefined,
        search: search || undefined,
        page,
        limit: 20,
        sort: 'placedAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
  });

  const orders = query.data?.data ?? [];
  const totalValue = addMoney(...orders.map((order) => order.total));

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Commerce operations"
        title="Orders with their support history."
        description="Orders give AI investigations the product, shipment and value context they need. Open an order to see items, tracking events and every linked conversation."
        actions={
          can('orders:write') ? (
            <OrderCreateDialog onCreated={(order) => setSelectedId(order.id)} />
          ) : null
        }
      />

      <section className="card overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2">
            <FilterTabs
              options={ORDER_TABS}
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              label="Order status"
            />
            <p className="font-mono text-[9.5px] tracking-[0.08em] text-ink-tertiary uppercase">
              {orders.length} visible · {formatCurrency(totalValue)} on this page
            </p>
          </div>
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
              placeholder="Search order or customer…"
              aria-label="Search orders"
              className="h-9 pl-9 text-[12px]"
            />
          </div>
        </div>

        {query.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((item) => (
              <Skeleton key={item} className="h-14 w-full" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState
              error={query.error}
              title="Orders could not load"
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : orders.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Package aria-hidden="true" />}
              title={status || search ? 'No orders match' : 'No orders yet'}
              description={
                status || search
                  ? 'Clear the search or choose another fulfilment status.'
                  : 'Create an order to give tickets and AI investigations purchase context.'
              }
              action={
                can('orders:write') && !status && !search ? (
                  <OrderCreateDialog onCreated={(order) => setSelectedId(order.id)} />
                ) : undefined
              }
              className="min-h-56"
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {orders.map((order) => (
                <li key={order.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(order.id)}
                    className="focus-ring block w-full px-4 py-3.5 text-left transition-colors hover:bg-surface-inset/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-mono text-[11.5px] font-medium text-ink">
                          {order.orderNumber}
                          <ArrowUpRight className="size-3 text-ink-tertiary" aria-hidden="true" />
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-ink-secondary">
                          {order.customer.name}
                        </p>
                      </div>
                      <span className="shrink-0 text-right">
                        <span className="block font-mono text-[12px] font-medium text-ink">
                          {formatCurrency(order.total, order.currency)}
                        </span>
                        <span className="mt-1 block">
                          <StatusBadge
                            meta={ORDER_STATUS_META[order.status]}
                            className="h-5 px-2 text-[9px]"
                          />
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9.5px] text-ink-tertiary">
                      <span>
                        {order._count?.items ?? 0} item
                        {order._count?.items === 1 ? '' : 's'}
                      </span>
                      <span>
                        {order._count?.shipments ?? 0} shipment
                        {order._count?.shipments === 1 ? '' : 's'}
                      </span>
                      <span>
                        {order._count?.tickets ?? 0} ticket
                        {order._count?.tickets === 1 ? '' : 's'}
                      </span>
                      <span className="ml-auto">{formatDate(order.placedAt)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[800px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Order</th>
                    <th className="px-3 py-2.5 font-medium">Customer</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Items</th>
                    <th className="px-3 py-2.5 font-medium">Tickets</th>
                    <th className="px-3 py-2.5 font-medium">Total</th>
                    <th className="px-4 py-2.5 text-right font-medium">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id} className="group">
                      <td className="border-t border-border px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedId(order.id)}
                          className="focus-ring block rounded-sm text-left"
                        >
                          <span className="flex items-center gap-2 font-mono text-[11.5px] font-medium text-ink group-hover:underline">
                            {order.orderNumber}
                            <ArrowUpRight
                              className="size-3 text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block text-[9.5px] text-ink-tertiary">
                            {order._count?.shipments ?? 0} shipment
                            {order._count?.shipments === 1 ? '' : 's'}
                          </span>
                        </button>
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        <span className="block text-[11.5px] text-ink">{order.customer.name}</span>
                        <span className="block text-[9.5px] text-ink-tertiary">
                          {order.customer.email}
                        </span>
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        <StatusBadge meta={ORDER_STATUS_META[order.status]} />
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {order._count?.items ?? 0}
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {order._count?.tickets ?? 0}
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink">
                        {formatCurrency(order.total, order.currency)}
                      </td>
                      <td className="border-t border-border px-4 py-3 text-right font-mono text-[10px] text-ink-tertiary">
                        {formatDate(order.placedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager meta={query.data?.meta} onPageChange={setPage} label="orders" />
          </>
        )}
      </section>

      <OrderDetailSheet
        orderId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[50vh] w-full rounded-panel" />}>
      <OrdersContent />
    </Suspense>
  );
}
