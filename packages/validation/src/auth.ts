import { z } from 'zod';
import {
  DEFAULT_CURRENCY,
  DEFAULT_LOCALE,
  DEFAULT_TIME_ZONE,
  DEFAULT_COUNTRY,
} from '@virtuaops/shared';
import { demoGstinSchema, emailSchema, moneySchema, passwordSchema, slugSchema } from './common';

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(80),
    email: emailSchema,
    password: passwordSchema,
    organizationName: z
      .string()
      .trim()
      .min(2, 'Enter your organization name')
      .max(80, 'Organization name must be 80 characters or fewer'),
    organizationSlug: slugSchema.optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Enter your password').max(128),
  })
  .strict();

export const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: slugSchema.optional(),
    timezone: z.string().trim().min(1).max(64).default(DEFAULT_TIME_ZONE),
    locale: z.string().trim().min(2).max(10).default(DEFAULT_LOCALE),
    currency: z.string().trim().length(3).toUpperCase().default(DEFAULT_CURRENCY),
    country: z.string().trim().length(2).toUpperCase().default(DEFAULT_COUNTRY),
  })
  .strict();

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    locale: z.string().trim().min(2).max(10).optional(),
    currency: z.string().trim().length(3).toUpperCase().optional(),
    country: z.string().trim().length(2).toUpperCase().optional(),
    gstin: demoGstinSchema,
    billingState: z.string().trim().max(100).optional(),
    settings: z
      .object({
        supportEmail: emailSchema.optional(),
        businessHours: z.string().trim().max(200).optional(),
        aiInvestigationEnabled: z.boolean().optional(),
        approvalThreshold: moneySchema.optional(),
      })
      .partial()
      .optional(),
  })
  .strict();

export const inviteMemberSchema = z
  .object({
    email: emailSchema,
    role: z.enum(['ADMIN', 'MANAGER', 'AGENT', 'VIEWER']),
  })
  .strict();

export const updateMemberSchema = z
  .object({
    role: z.enum(['ADMIN', 'MANAGER', 'AGENT', 'VIEWER']).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  })
  .strict()
  .refine((value) => value.role !== undefined || value.status !== undefined, {
    message: 'Provide a role or status change',
  });

export const acceptInvitationSchema = z.object({ token: z.string().trim().min(16).max(256) });

export const switchOrganizationSchema = z
  .object({ organizationId: z.string().trim().min(1) })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
