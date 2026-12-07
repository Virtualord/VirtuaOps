'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ORDER_STATUSES } from '@virtuaops/shared';
import { createOrderSchema } from '@virtuaops/validation';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import { ORDER_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { CustomerSummary, OrderDetail, Product } from '@/lib/types';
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
import { FieldError, Input, Label, Select } from '@/components/ui/input';

interface ItemDraft {
  productId: string;
  quantity: number;
}

const initialAddress = {
  line1: '',
  line2: '',
  city: '',
  region: '',
  postalCode: '',
  country: 'US',
};

export function OrderCreateDialog({ onCreated }: { onCreated?: (order: OrderDetail) => void }) {
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [status, setStatus] = useState('CONFIRMED');
  const [address, setAddress] = useState(initialAddress);
  const [items, setItems] = useState<ItemDraft[]>([{ productId: '', quantity: 1 }]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();

  const customersQuery = useQuery({
    queryKey: ['customers', organizationId, 'order-create'],
    queryFn: () =>
      api.getList<CustomerSummary>(organizationPath(organizationId, '/customers'), {
        limit: 100,
        sort: 'name',
        order: 'asc',
      }),
    enabled: open && Boolean(organizationId),
  });

  const productsQuery = useQuery({
    queryKey: ['products', organizationId, 'order-create'],
    queryFn: () =>
      api.getList<Product>(organizationPath(organizationId, '/products'), {
        limit: 100,
        active: 'true',
        sort: 'name',
        order: 'asc',
      }),
    enabled: open && Boolean(organizationId),
  });

  const products = productsQuery.data?.data ?? [];
  const productsById = new Map(products.map((product) => [product.id, product]));
  const estimatedTotal = items.reduce((total, item) => {
    const product = productsById.get(item.productId);
    return total + (product ? product.priceCents * item.quantity : 0);
  }, 0);
  const currency = productsById.get(items[0]?.productId ?? '')?.currency ?? 'USD';

  const mutation = useMutation({
    mutationFn: (payload: unknown) =>
      api.postData<OrderDetail>(organizationPath(organizationId, '/orders'), payload),
    onSuccess: (order) => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success(`Order ${order.orderNumber} created`);
      setOpen(false);
      setCustomerId('');
      setOrderNumber('');
      setStatus('CONFIRMED');
      setAddress(initialAddress);
      setItems([{ productId: '', quantity: 1 }]);
      setNotes('');
      onCreated?.(order);
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  function updateItem(index: number, patch: Partial<ItemDraft>) {
    setItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    );
    setErrors((current) => {
      const next = { ...current };
      delete next[`items.${index}.productId`];
      delete next[`items.${index}.quantity`];
      return next;
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError('');
    const payload = {
      customerId,
      orderNumber: orderNumber.trim().toUpperCase(),
      status,
      shippingAddress: {
        line1: address.line1.trim(),
        line2: address.line2.trim() || undefined,
        city: address.city.trim(),
        region: address.region.trim(),
        postalCode: address.postalCode.trim(),
        country: address.country.trim().toUpperCase(),
      },
      items: items.map((item) => ({
        productId: item.productId,
        quantity: Number(item.quantity) || 0,
      })),
      notes: notes.trim() || undefined,
    };
    const parsed = createOrderSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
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
        <Button size="md">
          <Plus aria-hidden="true" />
          New order
        </Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Create an order</DialogTitle>
          <DialogDescription>
            Build the order from active products. Totals are calculated by the server from current
            product prices.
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

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="order-customer">Customer</Label>
              <Select
                id="order-customer"
                value={customerId}
                onChange={(event) => {
                  setCustomerId(event.target.value);
                  setErrors((current) => ({ ...current, customerId: '' }));
                }}
                className="h-11 w-full"
                aria-invalid={Boolean(errors.customerId)}
              >
                <option value="">
                  {customersQuery.isLoading ? 'Loading…' : 'Choose a customer'}
                </option>
                {(customersQuery.data?.data ?? []).map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name} · {customer.email}
                  </option>
                ))}
              </Select>
              <FieldError>{errors.customerId}</FieldError>
            </div>
            <div>
              <Label htmlFor="order-status">Status</Label>
              <Select
                id="order-status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="h-11 w-full"
              >
                {ORDER_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {ORDER_STATUS_META[value].label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="order-number">Order number</Label>
              <Input
                id="order-number"
                value={orderNumber}
                onChange={(event) => {
                  setOrderNumber(event.target.value.toUpperCase());
                  setErrors((current) => ({ ...current, orderNumber: '' }));
                }}
                placeholder="ORD-1088"
                className="font-mono"
                aria-invalid={Boolean(errors.orderNumber)}
              />
              <FieldError>{errors.orderNumber}</FieldError>
            </div>
            <div>
              <Label htmlFor="order-notes">Notes (optional)</Label>
              <Input
                id="order-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Internal order context"
              />
            </div>
          </div>

          <fieldset className="rounded-card border border-border p-3.5">
            <legend className="px-1 text-[11px] font-medium text-ink-secondary">
              Shipping address
            </legend>
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-4">
                <Label htmlFor="address-line1">Address line 1</Label>
                <Input
                  id="address-line1"
                  value={address.line1}
                  onChange={(event) => setAddress({ ...address, line1: event.target.value })}
                  aria-invalid={Boolean(errors['shippingAddress.line1'])}
                />
                <FieldError>{errors['shippingAddress.line1']}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="address-line2">Line 2 (optional)</Label>
                <Input
                  id="address-line2"
                  value={address.line2}
                  onChange={(event) => setAddress({ ...address, line2: event.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="address-city">City</Label>
                <Input
                  id="address-city"
                  value={address.city}
                  onChange={(event) => setAddress({ ...address, city: event.target.value })}
                  aria-invalid={Boolean(errors['shippingAddress.city'])}
                />
                <FieldError>{errors['shippingAddress.city']}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="address-region">State / region</Label>
                <Input
                  id="address-region"
                  value={address.region}
                  onChange={(event) => setAddress({ ...address, region: event.target.value })}
                  aria-invalid={Boolean(errors['shippingAddress.region'])}
                />
                <FieldError>{errors['shippingAddress.region']}</FieldError>
              </div>
              <div>
                <Label htmlFor="address-postal">Postal code</Label>
                <Input
                  id="address-postal"
                  value={address.postalCode}
                  onChange={(event) => setAddress({ ...address, postalCode: event.target.value })}
                  aria-invalid={Boolean(errors['shippingAddress.postalCode'])}
                />
                <FieldError>{errors['shippingAddress.postalCode']}</FieldError>
              </div>
              <div>
                <Label htmlFor="address-country">Country</Label>
                <Input
                  id="address-country"
                  value={address.country}
                  maxLength={2}
                  onChange={(event) =>
                    setAddress({ ...address, country: event.target.value.toUpperCase() })
                  }
                  className="font-mono uppercase"
                  aria-invalid={Boolean(errors['shippingAddress.country'])}
                />
                <FieldError>{errors['shippingAddress.country']}</FieldError>
              </div>
            </div>
          </fieldset>

          <fieldset className="rounded-card border border-border p-3.5">
            <div className="flex items-center justify-between gap-2">
              <legend className="px-1 text-[11px] font-medium text-ink-secondary">Items</legend>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setItems((current) => [...current, { productId: '', quantity: 1 }])}
              >
                <Plus aria-hidden="true" />
                Add item
              </Button>
            </div>
            <div className="mt-1 space-y-2">
              {items.map((item, index) => (
                <div key={index} className="flex flex-wrap items-start gap-2">
                  <div className="min-w-[220px] flex-1">
                    <Select
                      value={item.productId}
                      onChange={(event) => updateItem(index, { productId: event.target.value })}
                      className="h-10 w-full"
                      aria-label={`Product ${index + 1}`}
                    >
                      <option value="">
                        {productsQuery.isLoading ? 'Loading products…' : 'Choose a product'}
                      </option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} · {product.sku} ·{' '}
                          {formatCurrency(product.priceCents, product.currency)}
                        </option>
                      ))}
                    </Select>
                    <FieldError>{errors[`items.${index}.productId`]}</FieldError>
                  </div>
                  <div className="w-24">
                    <Input
                      type="number"
                      min={1}
                      max={999}
                      value={item.quantity}
                      onChange={(event) =>
                        updateItem(index, { quantity: Number(event.target.value) })
                      }
                      aria-label={`Quantity ${index + 1}`}
                    />
                    <FieldError>{errors[`items.${index}.quantity`]}</FieldError>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setItems((current) =>
                        current.length > 1
                          ? current.filter((_, itemIndex) => itemIndex !== index)
                          : current,
                      )
                    }
                    disabled={items.length === 1}
                    aria-label={`Remove item ${index + 1}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
            <FieldError>{errors.items}</FieldError>
            <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
              <span className="font-mono text-[9.5px] tracking-[0.08em] text-ink-tertiary uppercase">
                Estimated total
              </span>
              <span className="data-number text-[14px] font-medium">
                {formatCurrency(estimatedTotal, currency)}
              </span>
            </div>
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              <Plus aria-hidden="true" />
              Create order
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
