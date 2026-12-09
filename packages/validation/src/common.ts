import {
  isValidIndianPhone,
  isValidIndianPinCode,
  isValidMoney,
  normalizeIndianPhone,
  normalizeMoney,
} from '@virtuaops/shared';
import { z } from 'zod';

export const idSchema = z.string().trim().min(1).max(64);

/** Indian mobile number in +91, 0-prefixed or bare 10-digit form. */
export const indianPhoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a 10-digit Indian mobile number')
  .max(20)
  .refine((value) => isValidIndianPhone(value), 'Enter a valid Indian mobile number')
  .transform((value) => normalizeIndianPhone(value) ?? value);

/** Six-digit Indian PIN code. */
export const indianPinCodeSchema = z
  .string()
  .trim()
  .refine((value) => isValidIndianPinCode(value), 'Enter a valid six-digit PIN code');

/** Monetary amount as a canonical decimal string, e.g. "1299.00". */
export const moneySchema = z
  .union([z.string(), z.number()])
  .refine((value) => isValidMoney(value), 'Enter a valid amount with up to two decimals')
  .transform((value) => normalizeMoney(value));

/**
 * GSTIN values in this demo must be clearly fictional. Real 15-character GSTINs
 * are deliberately rejected so the product cannot accidentally suggest a tax
 * registration.
 */
export const demoGstinSchema = z
  .string()
  .trim()
  .max(48)
  .refine(
    (value) => value === '' || value.startsWith('DEMO-GSTIN-'),
    'Demo GSTIN values must start with DEMO-GSTIN-',
  )
  .optional();

export const indianAddressSchema = z
  .object({
    line1: z.string().trim().min(2).max(200),
    line2: z.string().trim().max(200).optional(),
    landmark: z.string().trim().max(160).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(1).max(100),
    pinCode: indianPinCodeSchema,
    country: z.literal('IN').default('IN'),
  })
  .strict();

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Password must be 128 characters or fewer')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug must be at least 2 characters')
  .max(48, 'Slug must be 48 characters or fewer')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
  sort: z.string().trim().max(50).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

export const idParamSchema = z.object({ id: idSchema });
export const organizationParamSchema = z.object({ organizationId: idSchema });

export const orgScopedParamSchema = z.object({
  organizationId: idSchema,
  id: idSchema,
});

export const versionSchema = z.coerce.number().int().min(1);
