'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { TICKET_CATEGORIES, TICKET_CHANNELS, TICKET_PRIORITIES } from '@virtuaops/shared';
import { createTicketSchema } from '@virtuaops/validation';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { TICKET_CATEGORY_LABELS, TICKET_CHANNEL_LABELS, TICKET_PRIORITY_META } from '@/lib/labels';
import type { CustomerSummary } from '@/lib/types';
import { useWorkspace } from '@/providers/workspace-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FieldError, FieldHint, Input, Label, Select, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/cn';

const emptyForm = {
  mode: 'existing' as 'existing' | 'new',
  customerId: '',
  customerName: '',
  customerEmail: '',
  customerCompany: '',
  customerPhone: '',
  subject: '',
  description: '',
  priority: 'MEDIUM',
  category: 'ORDER_STATUS',
  channel: 'EMAIL',
};

type FormState = typeof emptyForm;

export function TicketCreateDialog({
  trigger,
  defaultCustomerId,
}: {
  trigger?: React.ReactNode;
  defaultCustomerId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>({
    ...emptyForm,
    customerId: defaultCustomerId ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const { organizationId } = useWorkspace();
  const router = useRouter();
  const queryClient = useQueryClient();

  const customersQuery = useQuery({
    queryKey: ['customers', organizationId, 'ticket-create'],
    queryFn: () =>
      api.getList<CustomerSummary>(organizationPath(organizationId, '/customers'), {
        limit: 100,
        sort: 'name',
        order: 'asc',
      }),
    enabled: open && Boolean(organizationId),
  });

  const mutation = useMutation({
    mutationFn: (payload: unknown) =>
      api.postData<{ id: string; number: number; aiRunId: string | null }>(
        organizationPath(organizationId, '/tickets'),
        payload,
      ),
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      toast.success(`Ticket #${ticket.number} opened`, {
        description: ticket.aiRunId
          ? 'An AI investigation has been queued automatically.'
          : 'The conversation is ready for a first response.',
      });
      setOpen(false);
      setForm({ ...emptyForm });
      router.push(`/tickets/${ticket.id}`);
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: '' }));
    setServerError('');
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError('');

    const payload = {
      ...(form.mode === 'existing'
        ? { customerId: form.customerId }
        : {
            customer: {
              name: form.customerName.trim(),
              email: form.customerEmail.trim().toLowerCase(),
              company: form.customerCompany.trim() || undefined,
              phone: form.customerPhone.trim() || undefined,
            },
          }),
      subject: form.subject.trim(),
      description: form.description.trim(),
      priority: form.priority,
      category: form.category,
      channel: form.channel,
    };

    const parsed = createTicketSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    mutation.mutate(parsed.data);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setErrors({});
          setServerError('');
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="md">
            <Plus aria-hidden="true" />
            New ticket
          </Button>
        )}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Open a ticket</DialogTitle>
          <DialogDescription>
            Create the conversation on behalf of a customer. If AI investigations are enabled, an
            evidence run starts automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {serverError ? (
            <div
              role="alert"
              className="rounded-control border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] text-danger"
            >
              {serverError}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-inset p-1">
            {(['existing', 'new'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => update('mode', mode)}
                aria-pressed={form.mode === mode}
                className={cn(
                  'focus-ring h-8 rounded-full text-[11.5px] font-medium transition-colors',
                  form.mode === mode ? 'bg-ink text-surface' : 'text-ink-secondary hover:text-ink',
                )}
              >
                {mode === 'existing' ? 'Existing customer' : 'New customer'}
              </button>
            ))}
          </div>

          {form.mode === 'existing' ? (
            <div>
              <Label htmlFor="ticket-customer">Customer</Label>
              <Select
                id="ticket-customer"
                value={form.customerId}
                onChange={(event) => update('customerId', event.target.value)}
                className="h-11 w-full"
                aria-invalid={Boolean(errors.customerId)}
              >
                <option value="">
                  {customersQuery.isLoading ? 'Loading customers…' : 'Choose a customer'}
                </option>
                {(customersQuery.data?.data ?? []).map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name} · {customer.email}
                    {customer.company ? ` · ${customer.company}` : ''}
                  </option>
                ))}
              </Select>
              <FieldError>{errors.customerId}</FieldError>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="new-customer-name">Customer name</Label>
                <Input
                  id="new-customer-name"
                  value={form.customerName}
                  onChange={(event) => update('customerName', event.target.value)}
                  placeholder="Meenal Bansal"
                  aria-invalid={Boolean(errors['customer.name'])}
                />
                <FieldError>{errors['customer.name']}</FieldError>
              </div>
              <div>
                <Label htmlFor="new-customer-email">Email</Label>
                <Input
                  id="new-customer-email"
                  type="email"
                  value={form.customerEmail}
                  onChange={(event) => update('customerEmail', event.target.value)}
                  placeholder="meenal@company.example"
                  aria-invalid={Boolean(errors['customer.email'])}
                />
                <FieldError>{errors['customer.email']}</FieldError>
              </div>
              <div>
                <Label htmlFor="new-customer-company">Company (optional)</Label>
                <Input
                  id="new-customer-company"
                  value={form.customerCompany}
                  onChange={(event) => update('customerCompany', event.target.value)}
                  placeholder="Sundar Interiors"
                />
              </div>
              <div>
                <Label htmlFor="new-customer-phone">Phone (optional)</Label>
                <Input
                  id="new-customer-phone"
                  value={form.customerPhone}
                  onChange={(event) => update('customerPhone', event.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="ticket-subject">Subject</Label>
            <Input
              id="ticket-subject"
              value={form.subject}
              onChange={(event) => update('subject', event.target.value)}
              placeholder="Short, specific summary of the request"
              aria-invalid={Boolean(errors.subject)}
            />
            <FieldError>{errors.subject}</FieldError>
          </div>

          <div>
            <Label htmlFor="ticket-description">Conversation</Label>
            <Textarea
              id="ticket-description"
              rows={4}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="Paste the customer's message. Include order numbers, dates and what they have already tried."
              aria-invalid={Boolean(errors.description)}
            />
            <FieldError>{errors.description}</FieldError>
            <FieldHint>The first message is recorded as a public customer message.</FieldHint>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="ticket-priority">Priority</Label>
              <Select
                id="ticket-priority"
                value={form.priority}
                onChange={(event) => update('priority', event.target.value)}
                className="h-11 w-full"
              >
                {TICKET_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {TICKET_PRIORITY_META[priority].label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ticket-category">Category</Label>
              <Select
                id="ticket-category"
                value={form.category}
                onChange={(event) => update('category', event.target.value)}
                className="h-11 w-full"
              >
                {TICKET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {TICKET_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ticket-channel">Channel</Label>
              <Select
                id="ticket-channel"
                value={form.channel}
                onChange={(event) => update('channel', event.target.value)}
                className="h-11 w-full"
              >
                {TICKET_CHANNELS.map((channel) => (
                  <option key={channel} value={channel}>
                    {TICKET_CHANNEL_LABELS[channel]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              <Sparkles aria-hidden="true" />
              Open and investigate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
