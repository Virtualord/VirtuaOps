import { z } from 'zod';
import { paginationSchema } from './common';

export const knowledgeListQuerySchema = paginationSchema.extend({
  status: z.enum(['UPLOADED', 'PROCESSING', 'READY', 'FAILED']).optional(),
});

export const createTextDocumentSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(500).optional(),
    content: z.string().trim().min(20, 'Add at least 20 characters of policy content').max(500_000),
    mimeType: z.enum(['text/plain', 'text/markdown']).default('text/markdown'),
  })
  .strict();

export const knowledgeSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter at least two characters').max(300),
  limit: z.coerce.number().int().min(1).max(12).default(5),
});

export type CreateTextDocumentInput = z.infer<typeof createTextDocumentSchema>;
