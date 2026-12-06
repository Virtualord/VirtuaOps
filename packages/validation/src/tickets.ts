import { z } from 'zod';
import {
  MESSAGE_VISIBILITIES,
  TICKET_CATEGORIES,
  TICKET_CHANNELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '@virtuaops/shared';
import { emailSchema, idSchema, paginationSchema, versionSchema } from './common';

export const ticketListQuerySchema = paginationSchema.extend({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  assigneeId: z.union([idSchema, z.literal('unassigned'), z.literal('me')]).optional(),
  customerId: idSchema.optional(),
  orderId: idSchema.optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});

const newCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: z.string().trim().max(40).optional(),
    company: z.string().trim().max(120).optional(),
  })
  .strict();

export const createTicketSchema = z
  .object({
    customerId: idSchema.optional(),
    customer: newCustomerSchema.optional(),
    orderId: idSchema.optional(),
    assigneeId: idSchema.optional(),
    subject: z.string().trim().min(4, 'Add a clear subject').max(200),
    description: z
      .string()
      .trim()
      .min(10, 'Add enough detail for an agent to investigate')
      .max(10_000),
    priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
    category: z.enum(TICKET_CATEGORIES).default('OTHER'),
    channel: z.enum(TICKET_CHANNELS).default('EMAIL'),
  })
  .strict()
  .refine((value) => Boolean(value.customerId) !== Boolean(value.customer), {
    message: 'Select an existing customer or create a new one',
    path: ['customerId'],
  });

export const updateTicketSchema = z
  .object({
    subject: z.string().trim().min(4).max(200).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    category: z.enum(TICKET_CATEGORIES).optional(),
    orderId: z.union([idSchema, z.null()]).optional(),
    version: versionSchema,
  })
  .strict();

export const assignTicketSchema = z
  .object({
    assigneeId: z.union([idSchema, z.null()]),
    version: versionSchema,
  })
  .strict();

export const changeTicketStatusSchema = z
  .object({
    status: z.enum(TICKET_STATUSES),
    note: z.string().trim().max(500).optional(),
    version: versionSchema,
  })
  .strict();

export const createMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Write a message')
      .max(20_000, 'Message must be 20,000 characters or fewer'),
    visibility: z.enum(MESSAGE_VISIBILITIES).default('PUBLIC'),
  })
  .strict();

export const ticketMessageQuerySchema = z.object({
  cursor: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const investigateTicketSchema = z
  .object({
    force: z.boolean().optional().default(false),
  })
  .strict();

export type CreateTicketInput = z.infer<typeof createTicketSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;
