'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { CUSTOMER_STATUSES } from '@virtuaops/shared';
import { createCustomerSchema } from '@virtuaops/validation';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { CUSTOMER_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { CustomerDetail, CustomerSummary } from '@/lib/types';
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
import { FieldError, Input, Label, Select, Textarea } from '@/components/ui/input';

type CustomerDraft = {
  name: string;
  email: string;
  phone: string;
  company: string;
  status: string;
  tags: string;
  notes: string;
};

function draftFrom(customer?: CustomerSummary | CustomerDetail | null): CustomerDraft {
  return {
    name: customer?.name ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    company: customer?.company ?? '',
    status: customer?.status ?? 'ACTIVE',
    tags: customer?.tags?.join(', ') ?? '',
    notes: customer && 'notes' in customer ? (customer.notes ?? '') : '',
  };
}

export function CustomerFormDialog({
  customer,
  trigger,
  onSaved,
}: {
  customer?: CustomerSummary | CustomerDetail | null;
  trigger?: React.ReactNode;
  onSaved?: (customer: CustomerSummary) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CustomerDraft>(draftFrom(customer));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();
  const editing = Boolean(customer);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editing && customer
        ? api.patchData<CustomerSummary>(
            organizationPath(organizationId, `/customers/${customer.id}`),
            payload,
          )
        : api.postData<CustomerSummary>(organizationPath(organizationId, '/customers'), payload),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      toast.success(editing ? 'Customer updated' : 'Customer created');
      onSaved?.(saved);
      setOpen(false);
      if (!editing) setDraft(draftFrom());
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  function update<K extends keyof CustomerDraft>(key: K, value: CustomerDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: '' }));
    setServerError('');
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError('');
    const tags = draft.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    const payload = {
      name: draft.name.trim(),
      email: draft.email.trim().toLowerCase(),
      phone: draft.phone.trim() || undefined,
      company: draft.company.trim() || undefined,
      status: draft.status,
      tags,
      ...(editing
        ? { notes: draft.notes.trim() || undefined }
        : { notes: draft.notes.trim() || undefined }),
    };

    const parsed = createCustomerSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    mutation.mutate(editing ? { ...parsed.data } : parsed.data);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(draftFrom(customer));
        if (!next) {
          setErrors({});
          setServerError('');
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="md">
            <Plus aria-hidden="true" />
            New customer
          </Button>
        )}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit customer' : 'Add a customer'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Update relationship context. Email changes are checked for duplicates inside this organization.'
              : 'Create a customer record that tickets and orders can attach to.'}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="customer-name">Name</Label>
              <Input
                id="customer-name"
                value={draft.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="Meenal Bansal"
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError>{errors.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="customer-email">Email</Label>
              <Input
                id="customer-email"
                type="email"
                value={draft.email}
                onChange={(event) => update('email', event.target.value)}
                placeholder="meenal@company.example"
                aria-invalid={Boolean(errors.email)}
              />
              <FieldError>{errors.email}</FieldError>
            </div>
            <div>
              <Label htmlFor="customer-company">Company (optional)</Label>
              <Input
                id="customer-company"
                value={draft.company}
                onChange={(event) => update('company', event.target.value)}
                placeholder="Sundar Interiors"
              />
              <FieldError>{errors.company}</FieldError>
            </div>
            <div>
              <Label htmlFor="customer-phone">Phone (optional)</Label>
              <Input
                id="customer-phone"
                value={draft.phone}
                onChange={(event) => update('phone', event.target.value)}
                placeholder="+91 98765 43210"
              />
              <FieldError>{errors.phone}</FieldError>
            </div>
            <div>
              <Label htmlFor="customer-status">Relationship status</Label>
              <Select
                id="customer-status"
                value={draft.status}
                onChange={(event) => update('status', event.target.value)}
                className="h-11 w-full"
              >
                {CUSTOMER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {CUSTOMER_STATUS_META[status].label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="customer-tags">Tags (comma separated)</Label>
              <Input
                id="customer-tags"
                value={draft.tags}
                onChange={(event) => update('tags', event.target.value)}
                placeholder="wholesale, priority"
                aria-invalid={Boolean(errors.tags)}
              />
              <FieldError>{errors.tags}</FieldError>
            </div>
          </div>

          <div>
            <Label htmlFor="customer-notes">Relationship notes (optional)</Label>
            <Textarea
              id="customer-notes"
              rows={3}
              value={draft.notes}
              onChange={(event) => update('notes', event.target.value)}
              placeholder="Context that helps agents handle this customer well."
            />
            <FieldError>{errors.notes}</FieldError>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              {editing ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {editing ? 'Save changes' : 'Create customer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
