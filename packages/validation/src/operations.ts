import { z } from 'zod';
import {
  CUSTOMER_STATUSES,
  DEFAULT_CURRENCY,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  SHIPMENT_STATUSES,
} from '@virtuaops/shared';
import {
  demoGstinSchema,
  emailSchema,
  idSchema,
  indianAddressSchema,
  indianPhoneSchema,
  moneySchema,
  paginationSchema,
} from './common';

const phoneSchema = indianPhoneSchema.optional();

export const customerListQuerySchema = paginationSchema.extend({
  status: z.enum(CUSTOMER_STATUSES).optional(),
  tag: z.string().trim().max(40).optional(),
});

export const createCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: phoneSchema,
    company: z.string().trim().max(120).optional(),
    gstin: demoGstinSchema,
    address: indianAddressSchema.optional(),
    notes: z.string().trim().max(2000).optional(),
    status: z.enum(CUSTOMER_STATUSES).default('ACTIVE'),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  })
  .strict();

export const updateCustomerSchema = createCustomerSchema
  .omit({ email: true })
  .partial()
  .extend({
    email: emailSchema.optional(),
  })
  .strict();

export const orderListQuerySchema = paginationSchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  customerId: idSchema.optional(),
});

export const createOrderSchema = z
  .object({
    customerId: idSchema,
    orderNumber: z
      .string()
      .trim()
      .toUpperCase()
      .min(3)
      .max(40)
      .regex(/^[A-Z0-9-]+$/, 'Use letters, numbers and hyphens'),
    status: z.enum(ORDER_STATUSES).default('PENDING'),
    placedAt: z.iso.datetime().optional(),
    placeOfSupply: z.string().trim().min(1).max(100).optional(),
    shippingAddress: indianAddressSchema,
    items: z
      .array(
        z
          .object({
            productId: idSchema,
            quantity: z.coerce.number().int().min(1).max(999),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const shipmentListQuerySchema = paginationSchema.extend({
  status: z.enum(SHIPMENT_STATUSES).optional(),
  orderId: idSchema.optional(),
});

export const productListQuerySchema = paginationSchema.extend({
  active: z.enum(['true', 'false']).optional(),
});

export const createProductSchema = z
  .object({
    sku: z.string().trim().toUpperCase().min(2).max(40),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional(),
    price: moneySchema,
    currency: z.string().trim().length(3).toUpperCase().default(DEFAULT_CURRENCY),
    hsnCode: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, 'Use a 4–8 digit HSN code')
      .optional(),
    gstRate: z.coerce.number().min(0).max(28).default(18),
    active: z.boolean().default(true),
  })
  .strict();

export const updateProductSchema = createProductSchema.partial().strict();

export const createPaymentSchema = z
  .object({
    orderId: idSchema,
    method: z.enum(PAYMENT_METHODS),
    amount: moneySchema.optional(),
    reference: z.string().trim().min(4).max(64).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
