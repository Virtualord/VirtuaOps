'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Notification } from '@/lib/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/cn';

function destination(notification: Notification): string {
  switch (notification.entityType) {
    case 'Approval':
      return '/approvals';
    case 'Ticket':
      return notification.entityId ? `/tickets/${notification.entityId}` : '/tickets';
    case 'AIRun':
      return '/ai-runs';
    case 'KnowledgeDocument':
      return '/knowledge';
    case 'Organization':
      return '/settings';
    default:
      return notification.type === 'TEAM_UPDATED' ? '/team' : '/';
  }
}

export function NotificationsMenu() {
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();

  const query = useQuery({
    queryKey: ['notifications', organizationId, 'shell'],
    queryFn: () =>
      api.getList<Notification>(organizationPath(organizationId, '/notifications'), {
        limit: 8,
      }),
    enabled: Boolean(organizationId),
    refetchInterval: 60_000,
  });

  const unreadCount = query.data?.meta.unreadCount ?? 0;

  const markRead = useMutation({
    mutationFn: (notificationId: string) =>
      api.post(organizationPath(organizationId, `/notifications/${notificationId}/read`)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: () => api.post(organizationPath(organizationId, '/notifications/read-all')),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('All notifications marked as read');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const notifications = useMemo(() => query.data?.data ?? [], [query.data]);

  function openNotification(notification: Notification) {
    if (!notification.readAt) markRead.mutate(notification.id);
    router.push(destination(notification));
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="focus-ring relative grid size-10 place-items-center rounded-full border border-border bg-surface-raised text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Bell className="size-4" aria-hidden="true" />
          {unreadCount > 0 ? (
            <span className="absolute top-2 right-2 size-1.5 rounded-full bg-danger ring-2 ring-surface-raised" />
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[min(92vw,380px)] p-0" align="end">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-ink">Notifications</p>
            <p className="text-[11px] text-ink-tertiary">
              {unreadCount > 0 ? `${unreadCount} unread` : 'You are up to date'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => markAllRead.mutate()}
            disabled={unreadCount === 0 || markAllRead.isPending}
            className="focus-ring inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-inset hover:text-ink disabled:opacity-40"
          >
            <CheckCheck className="size-3.5" aria-hidden="true" />
            Mark all read
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-1.5">
          {query.isLoading ? (
            <div className="space-y-1.5 p-2">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-14 animate-pulse rounded-xl bg-surface-inset" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <p className="px-4 py-10 text-center text-[12.5px] text-ink-secondary">
              No notifications yet. AI investigations and approvals will appear here.
            </p>
          ) : (
            notifications.map((notification) => (
              <button
                key={notification.id}
                type="button"
                onClick={() => openNotification(notification)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-inset',
                  !notification.readAt && 'bg-signal/10',
                )}
              >
                <span
                  className={cn(
                    'mt-1.5 size-1.5 shrink-0 rounded-full',
                    notification.readAt ? 'bg-border-strong' : 'bg-signal-strong',
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-ink">
                    {notification.title}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-ink-secondary">
                    {notification.body}
                  </span>
                  <span className="mt-1 block text-[10.5px] text-ink-tertiary">
                    {formatRelative(notification.createdAt)}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
