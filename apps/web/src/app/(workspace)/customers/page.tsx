'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Search, Users } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { CUSTOMER_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { CustomerSummary } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { CustomerFormDialog } from '@/components/customers/customer-form-dialog';
import { CustomerDetailSheet } from '@/components/customers/customer-detail-sheet';

const CUSTOMER_TABS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'VIP', label: 'VIP' },
  { value: 'AT_RISK', label: 'At risk' },
  { value: 'INACTIVE', label: 'Inactive' },
];

function CustomersContent() {
  const { organizationId } = useWorkspace();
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
    queryKey: ['customers', organizationId, { status, search, page }],
    queryFn: () =>
      api.getList<CustomerSummary>(organizationPath(organizationId, '/customers'), {
        status: status || undefined,
        search: search || undefined,
        page,
        limit: 20,
        sort: 'updatedAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
  });

  const customers = query.data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Customer operations"
        title="The people behind the queue."
        description="Every ticket and order resolves to one customer record. Keep relationship context, status and history in one place."
        actions={<CustomerFormDialog />}
      />

      <section className="card overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <FilterTabs
            options={CUSTOMER_TABS}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            label="Customer status"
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
              placeholder="Search name, email or company…"
              aria-label="Search customers"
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
              title="Customers could not load"
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : customers.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Users aria-hidden="true" />}
              title={status || search ? 'No customers match' : 'No customers yet'}
              description={
                status || search
                  ? 'Clear the search or choose another status.'
                  : 'Add your first customer, or open a ticket and create one from the conversation.'
              }
              action={!status && !search ? <CustomerFormDialog /> : undefined}
              className="min-h-56"
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {customers.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(customer.id)}
                    className="focus-ring block w-full px-4 py-3.5 text-left transition-colors hover:bg-surface-inset/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate text-[12.5px] font-medium text-ink">
                          {customer.name}
                          <ArrowUpRight
                            className="size-3 shrink-0 text-ink-tertiary"
                            aria-hidden="true"
                          />
                        </p>
                        <p className="mt-0.5 truncate text-[10.5px] text-ink-tertiary">
                          {customer.email}
                        </p>
                      </div>
                      <span className="shrink-0">
                        <StatusBadge
                          meta={CUSTOMER_STATUS_META[customer.status]}
                          className="h-5 px-2 text-[9px]"
                        />
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-tertiary">
                      <span className="truncate">{customer.company ?? 'No company'}</span>
                      <span className="ml-auto font-mono">
                        {customer._count?.orders ?? 0} orders · {customer._count?.tickets ?? 0}{' '}
                        tickets
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Customer</th>
                    <th className="px-3 py-2.5 font-medium">Company</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Orders</th>
                    <th className="px-3 py-2.5 font-medium">Tickets</th>
                    <th className="px-4 py-2.5 text-right font-medium">Added</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id} className="group">
                      <td className="border-t border-border px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedId(customer.id)}
                          className="focus-ring block max-w-[300px] rounded-sm text-left"
                        >
                          <span className="flex items-center gap-2 text-[12.5px] font-medium text-ink group-hover:underline">
                            {customer.name}
                            <ArrowUpRight
                              className="size-3 text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-ink-tertiary">
                            {customer.email}
                          </span>
                        </button>
                      </td>
                      <td className="border-t border-border px-3 py-3 text-[11.5px] text-ink-secondary">
                        {customer.company ?? '—'}
                      </td>
                      <td className="border-t border-border px-3 py-3">
                        <StatusBadge meta={CUSTOMER_STATUS_META[customer.status]} />
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {customer._count?.orders ?? 0}
                      </td>
                      <td className="border-t border-border px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {customer._count?.tickets ?? 0}
                      </td>
                      <td className="border-t border-border px-4 py-3 text-right font-mono text-[10px] text-ink-tertiary">
                        {formatDate(customer.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager meta={query.data?.meta} onPageChange={setPage} label="customers" />
          </>
        )}
      </section>

      <CustomerDetailSheet
        customerId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />

      <p className="text-center text-[10.5px] text-ink-tertiary">
        Need a customer's orders?{' '}
        <Link
          href="/orders"
          className="underline decoration-border-strong underline-offset-4 hover:text-ink"
        >
          Open the order ledger
        </Link>
        .
      </p>
    </div>
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[50vh] w-full rounded-panel" />}>
      <CustomersContent />
    </Suspense>
  );
}
