import { z } from 'zod';
import { APPROVAL_STATUSES, APPROVAL_TYPES, AI_RUN_STATUSES } from '@virtuaops/shared';
import { idSchema, paginationSchema } from './common';

export const approvalListQuerySchema = paginationSchema.extend({
  status: z.enum(APPROVAL_STATUSES).optional(),
  search: z.string().trim().max(200).optional(),
  type: z.enum(APPROVAL_TYPES).optional(),
  ticketId: idSchema.optional(),
});

export const approveSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const rejectSchema = z
  .object({
    note: z.string().trim().min(3, 'Explain why this action was rejected').max(500),
  })
  .strict();

export const aiRunListQuerySchema = paginationSchema.extend({
  status: z.enum(AI_RUN_STATUSES).optional(),
  search: z.string().trim().max(200).optional(),
  ticketId: idSchema.optional(),
});

export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});

export const auditListQuerySchema = paginationSchema.extend({
  action: z.string().trim().max(100).optional(),
  search: z.string().trim().max(200).optional(),
  actorUserId: idSchema.optional(),
  entityType: z.string().trim().max(60).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});

export type ApprovalDecisionInput = z.infer<typeof approveSchema>;
