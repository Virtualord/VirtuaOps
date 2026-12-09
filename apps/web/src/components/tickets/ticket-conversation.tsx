'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, CornerDownLeft, Lock, MessageSquare, Send, UserRound } from 'lucide-react';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Message, TicketDetail } from '@/lib/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/cn';

function MessageRow({ message }: { message: Message }) {
  const internal = message.visibility === 'INTERNAL';
  const isCustomer = message.authorType === 'CUSTOMER';
  const isAi = message.authorType === 'AI';
  const isSystem = message.authorType === 'SYSTEM';
  const name = isCustomer
    ? 'Customer'
    : isAi
      ? 'VirtuaOps AI'
      : isSystem
        ? 'System'
        : (message.author?.name ?? 'Agent');

  if (isSystem) {
    return (
      <div className="flex items-center gap-3 px-2 py-1">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <p className="max-w-[80%] text-center font-mono text-[9.5px] tracking-[0.08em] text-ink-tertiary uppercase">
          {message.body}
        </p>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
    );
  }

  return (
    <article
      className={cn(
        'group relative rounded-card border px-4 py-3.5',
        internal
          ? 'border-warning/25 bg-warning-soft/55'
          : isCustomer
            ? 'border-border bg-surface-raised'
            : isAi
              ? 'border-signal-strong/35 bg-signal/12'
              : 'border-border bg-surface-inset/45',
      )}
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        {isAi ? (
          <span className="grid size-7 place-items-center rounded-full bg-ink text-signal">
            <Bot className="size-3.5" aria-hidden="true" />
          </span>
        ) : isCustomer ? (
          <span className="grid size-7 place-items-center rounded-full bg-sage text-ink">
            <UserRound className="size-3.5" aria-hidden="true" />
          </span>
        ) : (
          <Avatar name={name} src={message.author?.avatarUrl} size="xs" />
        )}
        <span className="text-[12px] font-semibold text-ink">{name}</span>
        {internal ? (
          <Badge tone="warning" className="h-5 px-2 text-[9.5px]" dot={false}>
            <Lock className="mr-0.5 size-2.5" aria-hidden="true" />
            Internal note
          </Badge>
        ) : isCustomer ? (
          <span className="font-mono text-[9px] tracking-[0.08em] text-ink-tertiary uppercase">
            Public
          </span>
        ) : null}
        <time
          dateTime={message.createdAt}
          title={formatDateTime(message.createdAt)}
          className="ml-auto shrink-0 font-mono text-[9.5px] text-ink-tertiary"
        >
          {formatRelative(message.createdAt)}
        </time>
      </header>
      <div className="pl-9 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink-secondary">
        {message.body}
      </div>
    </article>
  );
}

export function TicketConversation({ ticket }: { ticket: TicketDetail }) {
  const { organizationId, can } = useWorkspace();
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'INTERNAL'>('PUBLIC');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () =>
      api.postData<Message>(organizationPath(organizationId, `/tickets/${ticket.id}/messages`), {
        body: body.trim(),
        visibility,
      }),
    onSuccess: () => {
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['ticket', organizationId, ticket.id] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      toast.success(visibility === 'PUBLIC' ? 'Reply recorded' : 'Internal note added');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim() || mutation.isPending) return;
    mutation.mutate();
  }

  const closed = ticket.status === 'CLOSED';
  const messages = ticket.messages ?? [];

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-ink">
            <MessageSquare className="size-4 text-ink-tertiary" aria-hidden="true" />
            Conversation
          </h2>
          <p className="mt-0.5 text-[11px] text-ink-tertiary">
            {messages.length} message{messages.length === 1 ? '' : 's'} · customer-visible and
            internal notes
          </p>
        </div>
        <span className="rounded-full bg-surface-inset px-2.5 py-1 font-mono text-[9.5px] tracking-[0.08em] text-ink-secondary uppercase">
          {ticket.channel.toLowerCase()}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 lg:max-h-[calc(100dvh-430px)]">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-[12.5px] text-ink-secondary">
            No messages yet. Start the conversation below.
          </p>
        ) : (
          messages.map((message) => <MessageRow key={message.id} message={message} />)
        )}
      </div>

      {can('messages:write') ? (
        <form onSubmit={onSubmit} className="border-t border-border bg-surface-inset/35 p-4">
          {closed ? (
            <p className="rounded-control border border-border bg-surface-raised px-3 py-2.5 text-[12px] text-ink-secondary">
              This ticket is closed. Reopen it from the status control before replying.
            </p>
          ) : (
            <>
              <div className="mb-2 flex w-fit items-center gap-1 rounded-full bg-surface-raised p-1">
                {(['PUBLIC', 'INTERNAL'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setVisibility(option)}
                    aria-pressed={visibility === option}
                    className={cn(
                      'focus-ring inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition-colors',
                      visibility === option
                        ? option === 'PUBLIC'
                          ? 'bg-ink text-surface'
                          : 'bg-warning text-white'
                        : 'text-ink-secondary hover:text-ink',
                    )}
                  >
                    {option === 'PUBLIC' ? (
                      <CornerDownLeft className="size-3" aria-hidden="true" />
                    ) : (
                      <Lock className="size-3" aria-hidden="true" />
                    )}
                    {option === 'PUBLIC' ? 'Public reply' : 'Internal note'}
                  </button>
                ))}
              </div>
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={
                  visibility === 'PUBLIC'
                    ? 'Write a reply the customer will receive…'
                    : 'Add context for the team. Customers never see internal notes.'
                }
                rows={3}
                className="min-h-20 bg-surface-raised text-[13px]"
                aria-label={visibility === 'PUBLIC' ? 'Public reply' : 'Internal note'}
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-[10.5px] text-ink-tertiary">
                  {visibility === 'PUBLIC'
                    ? 'Public replies are recorded against first-response time.'
                    : 'Internal notes stay inside your organization.'}
                </p>
                <Button
                  type="submit"
                  size="sm"
                  loading={mutation.isPending}
                  disabled={!body.trim()}
                >
                  <Send aria-hidden="true" />
                  {visibility === 'PUBLIC' ? 'Send reply' : 'Save note'}
                </Button>
              </div>
            </>
          )}
        </form>
      ) : null}
    </div>
  );
}
