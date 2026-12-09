'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bot,
  CalendarClock,
  ChevronRight,
  ScrollText,
  Search,
  UserRound,
  Wrench,
} from 'lucide-react';
import { dateKeyInTimeZone, DEFAULT_TIME_ZONE } from '@virtuaops/shared';
import { api, organizationPath } from '@/lib/api';
import { formatDateTime, formatRelative, humanize } from '@/lib/format';
import { useWorkspace } from '@/providers/workspace-provider';
import type { AuditLog, Membership } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { JsonBlock } from '@/components/shared/json-block';

const ENTITY_TYPES = [
  'Ticket',
  'Message',
  'Approval',
  'AIRun',
  'Customer',
  'Order',
  'Product',
  'KnowledgeDocument',
  'Membership',
  'Invitation',
  'Integration',
  'Organization',
];

const ACTOR_TABS = [
  { value: '', label: 'Everyone' },
  { value: 'USER', label: 'People' },
  { value: 'AI', label: 'AI' },
  { value: 'SYSTEM', label: 'System' },
];

const ENTITY_TONE: Record<string, 'neutral' | 'info' | 'signal' | 'warning' | 'success'> = {
  Approval: 'signal',
  AIRun: 'info',
  Ticket: 'neutral',
  Message: 'neutral',
  KnowledgeDocument: 'success',
  Integration: 'warning',
  Organization: 'warning',
};

function dayLabel(value: string): string {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1_000);
  if (dateKeyInTimeZone(date) === dateKeyInTimeZone(today)) return 'Today';
  if (dateKeyInTimeZone(date) === dateKeyInTimeZone(yesterday)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: DEFAULT_TIME_ZONE,
  }).format(date);
}

function actorIcon(actorType: AuditLog['actorType']) {
  if (actorType === 'AI') return Bot;
  if (actorType === 'SYSTEM') return Wrench;
  return UserRound;
}

function AuditDetailSheet({
  log,
  open,
  onOpenChange,
}: {
  log: AuditLog | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-[560px]" className="p-0">
        <DialogTitle className="sr-only">Audit event detail</DialogTitle>
        <DialogDescription className="sr-only">
          Immutable audit record including actor, entity, metadata and request context.
        </DialogDescription>
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
            Audit event
          </p>
          <p className="mt-1 text-[13px] font-medium text-ink">Immutable activity record</p>
        </div>
        {!log ? null : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={ENTITY_TONE[log.entityType] ?? 'neutral'} dot={false}>
                  {humanize(log.entityType)}
                </Badge>
                <span className="font-mono text-[9.5px] text-ink-tertiary">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
              <h2 className="mt-2 text-[20px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                {humanize(log.action.replaceAll('.', ' '))}
              </h2>
              <p className="mt-1 font-mono text-[10px] text-ink-tertiary">{log.action}</p>
            </div>

            <dl className="divide-y divide-border rounded-card border border-border bg-surface-raised px-4">
              <div className="flex items-start justify-between gap-4 py-3">
                <dt className="text-[11px] text-ink-tertiary">Actor</dt>
                <dd className="text-right text-[11.5px] text-ink">
                  {log.actor ? (
                    <>
                      {log.actor.name}
                      <span className="block text-[10px] text-ink-tertiary">{log.actor.email}</span>
                    </>
                  ) : (
                    <span className="text-ink-secondary">System process</span>
                  )}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3">
                <dt className="text-[11px] text-ink-tertiary">Actor type</dt>
                <dd className="text-right text-[11.5px] text-ink">{humanize(log.actorType)}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3">
                <dt className="text-[11px] text-ink-tertiary">Entity</dt>
                <dd className="max-w-[60%] text-right font-mono text-[10.5px] break-all text-ink">
                  {log.entityType}
                  {log.entityId ? (
                    <span className="block text-[9.5px] text-ink-tertiary">{log.entityId}</span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3">
                <dt className="text-[11px] text-ink-tertiary">IP address</dt>
                <dd className="font-mono text-[10.5px] text-ink">{log.ipAddress ?? '—'}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-3">
                <dt className="text-[11px] text-ink-tertiary">Recorded</dt>
                <dd className="text-right text-[10.5px] text-ink">
                  {formatDateTime(log.createdAt)}
                  <span className="block text-[9.5px] text-ink-tertiary">
                    {formatRelative(log.createdAt)}
                  </span>
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-[12.5px] font-semibold text-ink">Event metadata</h3>
              <JsonBlock
                value={Object.keys(log.metadata ?? {}).length ? log.metadata : null}
                label="Metadata"
                defaultOpen
                className="mt-2"
              />
            </div>

            <p className="rounded-xl bg-surface-inset/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-tertiary">
              Audit records are append-only. This entry cannot be edited or deleted from the
              application, including by organization owners.
            </p>
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}

export default function AuditPage() {
  const { organizationId, can } = useWorkspace();
  const [actorType, setActorType] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actorUserId, setActorUserId] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const canSeeMembers = can('team:read');

  const membersQuery = useQuery({
    queryKey: ['members', organizationId],
    queryFn: () => api.getData<Membership[]>(organizationPath(organizationId, '/members')),
    enabled: Boolean(organizationId) && canSeeMembers,
    staleTime: 60_000,
  });

  const query = useQuery({
    queryKey: ['audit', organizationId, { entityType, actorUserId, search, from, to, page }],
    queryFn: () =>
      api.getList<AuditLog>(organizationPath(organizationId, '/audit'), {
        entityType: entityType || undefined,
        actorUserId: actorUserId || undefined,
        search: search.trim() || undefined,
        from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
        page,
        pageSize: 30,
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
  });

  const logs = useMemo(() => {
    const entries = query.data?.data ?? [];
    if (!actorType) return entries;
    return entries.filter((log) => log.actorType === actorType);
  }, [query.data, actorType]);

  const groups = useMemo(() => {
    const grouped = new Map<string, AuditLog[]>();
    for (const log of logs) {
      const key = dayLabel(log.createdAt);
      const list = grouped.get(key) ?? [];
      list.push(log);
      grouped.set(key, list);
    }
    return [...grouped.entries()];
  }, [logs]);

  const hasFilters = Boolean(entityType || actorUserId || search || from || to || actorType);

  function clearFilters() {
    setActorType('');
    setEntityType('');
    setActorUserId('');
    setSearch('');
    setFrom('');
    setTo('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Trust surface"
        title="Every action, accounted for."
        description="Append-only records of decisions, AI workflow events, membership changes and configuration updates. Scoped to this organization and readable by managers and above."
        actions={
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface-raised px-3 py-2">
            <ScrollText className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            <span className="font-mono text-[10px] text-ink-secondary">
              {query.data?.meta.total ?? 0} recorded events
            </span>
          </div>
        }
      />

      <section className="card overflow-hidden p-0">
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <FilterTabs
              options={ACTOR_TABS}
              value={actorType}
              onChange={(value) => {
                setActorType(value);
                setPage(1);
              }}
              label="Actor type"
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
                placeholder="Search action or entity…"
                aria-label="Search audit events"
                className="h-9 pl-9 text-[12px]"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label
                htmlFor="audit-entity"
                className="mb-1 font-mono text-[8.5px] tracking-[0.1em] uppercase"
              >
                Entity
              </Label>
              <Select
                id="audit-entity"
                value={entityType}
                onChange={(event) => {
                  setEntityType(event.target.value);
                  setPage(1);
                }}
                className="h-9 w-full text-[11px]"
              >
                <option value="">All entities</option>
                {ENTITY_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label
                htmlFor="audit-actor"
                className="mb-1 font-mono text-[8.5px] tracking-[0.1em] uppercase"
              >
                Actor
              </Label>
              <Select
                id="audit-actor"
                value={actorUserId}
                onChange={(event) => {
                  setActorUserId(event.target.value);
                  setPage(1);
                }}
                className="h-9 w-full text-[11px]"
                disabled={!canSeeMembers}
              >
                <option value="">Anyone</option>
                {(membersQuery.data ?? []).map((member) => (
                  <option key={member.user.id} value={member.user.id}>
                    {member.user.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label
                htmlFor="audit-from"
                className="mb-1 font-mono text-[8.5px] tracking-[0.1em] uppercase"
              >
                From
              </Label>
              <Input
                id="audit-from"
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
                className="h-9 text-[11px]"
              />
            </div>
            <div>
              <Label
                htmlFor="audit-to"
                className="mb-1 font-mono text-[8.5px] tracking-[0.1em] uppercase"
              >
                To
              </Label>
              <div className="flex gap-2">
                <Input
                  id="audit-to"
                  type="date"
                  value={to}
                  onChange={(event) => {
                    setTo(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 text-[11px]"
                />
                {hasFilters ? (
                  <Button variant="ghost" size="sm" className="shrink-0" onClick={clearFilters}>
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {query.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((item) => (
              <Skeleton key={item} className="h-12 w-full" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorState
              error={query.error}
              title="The audit log could not load"
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<CalendarClock aria-hidden="true" />}
              title={hasFilters ? 'No events match these filters' : 'No audit events yet'}
              description={
                hasFilters
                  ? 'Clear or widen the filters to inspect more of the trail.'
                  : 'Creating or changing tickets, customers and approvals writes the first records here.'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
              className="min-h-56"
            />
          </div>
        ) : (
          <>
            <div className="md:hidden">
              {groups.map(([day, entries]) => (
                <div key={day}>
                  <p className="border-t border-border bg-surface-inset/30 px-4 py-1.5 font-mono text-[8.5px] tracking-[0.12em] text-ink-tertiary uppercase">
                    {day}
                  </p>
                  <ul className="divide-y divide-border">
                    {entries.map((log) => {
                      const Icon = actorIcon(log.actorType);
                      const metadata = Object.entries(log.metadata ?? {}).slice(0, 2);
                      return (
                        <li key={log.id}>
                          <button
                            type="button"
                            onClick={() => setSelected(log)}
                            className="focus-ring flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-inset/40"
                          >
                            <span className="mt-0.5 shrink-0">
                              {log.actor ? (
                                <Avatar name={log.actor.name} size="xs" />
                              ) : (
                                <span className="grid size-6 place-items-center rounded-full bg-surface-inset text-ink-tertiary">
                                  <Icon className="size-3" aria-hidden="true" />
                                </span>
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-[11.5px] font-medium text-ink">
                                  {log.actor?.name ??
                                    (log.actorType === 'AI' ? 'AI workflow' : 'System')}
                                </span>
                                <span className="shrink-0 font-mono text-[9px] text-ink-tertiary">
                                  {new Intl.DateTimeFormat('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                    hour12: false,
                                    timeZone: DEFAULT_TIME_ZONE,
                                  }).format(new Date(log.createdAt))}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-ink-secondary">
                                {humanize(log.action.replaceAll('.', ' '))}
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                                <StatusBadge
                                  meta={{
                                    label: humanize(log.entityType),
                                    tone: ENTITY_TONE[log.entityType] ?? 'neutral',
                                  }}
                                  className="h-5 px-2 text-[9px]"
                                />
                                {metadata.length > 0 ? (
                                  <span className="truncate font-mono text-[8.5px] text-ink-tertiary">
                                    {metadata
                                      .map(
                                        ([key, value]) =>
                                          `${key}: ${typeof value === 'object' ? '{…}' : String(value)}`,
                                      )
                                      .join(' · ')}
                                  </span>
                                ) : null}
                                <span className="ml-auto shrink-0 font-mono text-[8.5px] text-ink-tertiary">
                                  {formatRelative(log.createdAt)}
                                </span>
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">When</th>
                    <th className="px-3 py-2.5 font-medium">Actor</th>
                    <th className="px-3 py-2.5 font-medium">Action</th>
                    <th className="px-3 py-2.5 font-medium">Entity</th>
                    <th className="px-3 py-2.5 font-medium">Metadata</th>
                    <th className="px-4 py-2.5 text-right font-medium" aria-label="Open" />
                  </tr>
                </thead>
                {groups.map(([day, entries]) => (
                  <tbody key={day}>
                    <tr>
                      <td
                        colSpan={6}
                        className="border-t border-border bg-surface-inset/30 px-4 py-1.5 font-mono text-[8.5px] tracking-[0.12em] text-ink-tertiary uppercase"
                      >
                        {day}
                      </td>
                    </tr>
                    {entries.map((log) => {
                      const Icon = actorIcon(log.actorType);
                      const metadata = Object.entries(log.metadata ?? {}).slice(0, 2);
                      return (
                        <tr
                          key={log.id}
                          className="group cursor-pointer transition-colors hover:bg-surface-inset/40"
                          onClick={() => setSelected(log)}
                        >
                          <td className="border-t border-border px-4 py-2.5 align-middle">
                            <span className="font-mono text-[10px] text-ink-secondary">
                              {new Intl.DateTimeFormat('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                                hour12: false,
                                timeZone: DEFAULT_TIME_ZONE,
                              }).format(new Date(log.createdAt))}
                            </span>
                            <span className="block font-mono text-[8.5px] text-ink-tertiary">
                              {formatRelative(log.createdAt)}
                            </span>
                          </td>
                          <td className="border-t border-border px-3 py-2.5">
                            <span className="flex items-center gap-2">
                              {log.actor ? (
                                <Avatar name={log.actor.name} size="xs" />
                              ) : (
                                <span className="grid size-6 place-items-center rounded-full bg-surface-inset text-ink-tertiary">
                                  <Icon className="size-3" aria-hidden="true" />
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="block truncate text-[11px] font-medium text-ink">
                                  {log.actor?.name ??
                                    (log.actorType === 'AI' ? 'AI workflow' : 'System')}
                                </span>
                                <span className="block font-mono text-[8.5px] tracking-[0.06em] text-ink-tertiary uppercase">
                                  {log.actorType}
                                </span>
                              </span>
                            </span>
                          </td>
                          <td className="border-t border-border px-3 py-2.5">
                            <span className="block max-w-[260px] truncate text-[11.5px] text-ink">
                              {humanize(log.action.replaceAll('.', ' '))}
                            </span>
                            <span className="block font-mono text-[8.5px] text-ink-tertiary">
                              {log.action}
                            </span>
                          </td>
                          <td className="border-t border-border px-3 py-2.5">
                            <StatusBadge
                              meta={{
                                label: humanize(log.entityType),
                                tone: ENTITY_TONE[log.entityType] ?? 'neutral',
                              }}
                              className="h-5 px-2 text-[9px]"
                            />
                          </td>
                          <td className="border-t border-border px-3 py-2.5">
                            {metadata.length === 0 ? (
                              <span className="text-[10px] text-ink-tertiary">—</span>
                            ) : (
                              <span className="flex flex-wrap gap-1">
                                {metadata.map(([key, value]) => (
                                  <span
                                    key={key}
                                    className="max-w-[150px] truncate rounded-full bg-surface-inset px-2 py-0.5 font-mono text-[8.5px] text-ink-secondary"
                                    title={`${key}: ${String(value)}`}
                                  >
                                    {key}: {typeof value === 'object' ? '{…}' : String(value)}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                          <td className="border-t border-border px-4 py-2.5 text-right">
                            <ChevronRight
                              className="ml-auto size-3.5 text-ink-tertiary transition-transform group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
            <Pager meta={query.data?.meta} onPageChange={setPage} label="events" />
          </>
        )}
      </section>

      <p className="text-center text-[10px] leading-relaxed text-ink-tertiary">
        Rows are written in the same transaction as the change they describe. Actor type{' '}
        <span className="font-mono">AI</span> marks workflow decisions and execution records;{' '}
        <span className="font-mono">SYSTEM</span> marks background processing.
      </p>

      <AuditDetailSheet
        log={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
