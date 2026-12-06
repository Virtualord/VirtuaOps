import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '@virtuaops/database';
import { ERROR_CODES } from '@virtuaops/shared';
import { createTextDocumentSchema, knowledgeListQuerySchema } from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { AppError, conflict, notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendCreated, sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';
import { enqueueOutbox } from '../../lib/outbox';
import { emitOrganizationEvent } from '../../realtime';
import { storage } from '../../storage';
import { embeddings } from '../../embeddings';

export const knowledgeRouter = Router({ mergeParams: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const ALLOWED_MIME = new Map([
  ['application/pdf', 'pdf'],
  ['text/plain', 'txt'],
  ['text/markdown', 'md'],
  ['text/x-markdown', 'md'],
  ['application/octet-stream', 'md'],
]);

const uploadBodySchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional(),
});

const searchQuerySchema = z
  .object({
    q: z.string().trim().min(2).max(300).optional(),
    query: z.string().trim().min(2).max(300).optional(),
    limit: z.coerce.number().int().min(1).max(12).default(5),
  })
  .transform((value) => ({ query: value.query ?? value.q ?? '', limit: value.limit }))
  .refine((value) => value.query.length >= 2, {
    message: 'Enter at least two characters',
    path: ['query'],
  });

interface SearchRow {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  metadata: unknown;
  title: string;
  fileName: string;
  score: number;
}

knowledgeRouter.get(
  '/',
  requirePermission('knowledge:read'),
  validate({ query: knowledgeListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof knowledgeListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where = {
      organizationId: tenant.organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { fileName: { contains: query.search, mode: 'insensitive' as const } },
              { description: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [documents, total] = await prisma.$transaction([
      prisma.knowledgeDocument.findMany({
        where,
        select: {
          id: true,
          title: true,
          description: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          status: true,
          version: true,
          chunkCount: true,
          error: true,
          processedAt: true,
          createdAt: true,
          updatedAt: true,
          uploadedBy: { select: { id: true, name: true } },
        },
        orderBy: { updatedAt: query.order },
        skip,
        take,
      }),
      prisma.knowledgeDocument.count({ where }),
    ]);
    sendList(res, documents, paginationMeta(total, page, pageSize));
  }),
);

knowledgeRouter.post(
  '/',
  requirePermission('knowledge:write'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const file = req.file;
    let title: string;
    let description: string | undefined;
    let body: Buffer;
    let fileName: string;
    let mimeType: string;

    if (file) {
      const parsed = uploadBodySchema.parse(req.body);
      title = parsed.title;
      description = parsed.description;
      const format = ALLOWED_MIME.get(file.mimetype);
      if (!format) {
        throw new AppError(
          422,
          ERROR_CODES.DOCUMENT_UNSUPPORTED,
          'Upload a PDF, Markdown or plain-text file',
        );
      }
      const extension = (file.originalname.split('.').pop() ?? '').toLowerCase();
      if (!['pdf', 'md', 'markdown', 'txt'].includes(extension)) {
        throw new AppError(
          422,
          ERROR_CODES.DOCUMENT_UNSUPPORTED,
          'Upload a PDF, Markdown or plain-text file',
        );
      }
      body = file.buffer;
      fileName = sanitizeFileName(file.originalname);
      mimeType = file.mimetype;
    } else {
      const parsed = createTextDocumentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          422,
          ERROR_CODES.VALIDATION_ERROR,
          'Upload a file or provide title and content',
          parsed.error.issues,
        );
      }
      title = parsed.data.title;
      description = parsed.data.description;
      body = Buffer.from(parsed.data.content, 'utf8');
      fileName = `${title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80)}.md`;
      mimeType = parsed.data.mimeType;
    }

    if (body.byteLength === 0) {
      throw new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'The document is empty');
    }
    if (body.byteLength > 10 * 1024 * 1024) {
      throw new AppError(413, ERROR_CODES.VALIDATION_ERROR, 'Documents must be 10 MB or smaller');
    }

    const documentId = randomUUID();
    const storageKey = `${tenant.organizationId}/knowledge/${documentId}/${fileName}`;
    const contentHash = createHash('sha256').update(body).digest('hex');

    await storage.put(storageKey, body, { contentType: mimeType });

    try {
      const document = await prisma.$transaction(async (tx) => {
        const created = await tx.knowledgeDocument.create({
          data: {
            id: documentId,
            organizationId: tenant.organizationId,
            title,
            description,
            fileName,
            mimeType,
            sizeBytes: body.byteLength,
            storageKey,
            contentHash,
            status: 'UPLOADED',
            uploadedById: tenant.userId,
          },
          select: {
            id: true,
            title: true,
            description: true,
            fileName: true,
            mimeType: true,
            sizeBytes: true,
            status: true,
            chunkCount: true,
            createdAt: true,
          },
        });

        await writeAudit(tx, {
          organizationId: tenant.organizationId,
          actorUserId: tenant.userId,
          action: 'knowledge.document_uploaded',
          entityType: 'KnowledgeDocument',
          entityId: created.id,
          metadata: { title, fileName, sizeBytes: body.byteLength, mimeType },
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        });
        await enqueueOutbox(tx, {
          organizationId: tenant.organizationId,
          type: 'document.ingestion.requested',
          aggregateType: 'KnowledgeDocument',
          aggregateId: created.id,
          payload: { documentId: created.id },
        });
        return created;
      });

      await emitOrganizationEvent(tenant.organizationId, 'knowledge.updated', {
        documentId: document.id,
        status: document.status,
      });
      sendCreated(res, document);
    } catch (error) {
      await storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }),
);

knowledgeRouter.get(
  '/search',
  requirePermission('knowledge:read'),
  validate({ query: searchQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<{ query: string; limit: number }>(req, 'query');

    let vector: string;
    try {
      const embedding = await embeddings.embedQuery(query.query);
      vector = `[${embedding.join(',')}]`;
    } catch (error) {
      throw new AppError(
        503,
        ERROR_CODES.PROVIDER_UNAVAILABLE,
        'Semantic search is temporarily unavailable',
        error instanceof Error ? error.message : undefined,
      );
    }

    const rows = await prisma.$queryRaw<SearchRow[]>`
      SELECT
        c."id",
        c."documentId",
        c."chunkIndex",
        c."content",
        c."metadata",
        d."title",
        d."fileName",
        (1 - (c."embedding" <=> ${vector}::vector))::float8 AS "score"
      FROM "DocumentChunk" AS c
      INNER JOIN "KnowledgeDocument" AS d ON d."id" = c."documentId"
      WHERE c."organizationId" = ${tenant.organizationId}
        AND c."embedding" IS NOT NULL
        AND d."deletedAt" IS NULL
        AND d."status" = 'READY'
      ORDER BY c."embedding" <=> ${vector}::vector
      LIMIT ${query.limit}
    `;

    sendData(
      res,
      rows.map((row) => ({
        id: row.id,
        documentId: row.documentId,
        title: row.title,
        fileName: row.fileName,
        chunkIndex: row.chunkIndex,
        excerpt: row.content,
        metadata: row.metadata,
        score: Number(row.score),
      })),
    );
  }),
);

knowledgeRouter.get(
  '/:documentId',
  requirePermission('knowledge:read'),
  validate({
    params: z.object({
      organizationId: z.string(),
      documentId: z.string().min(1).max(64),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { documentId } = getValidated<{ documentId: string }>(req, 'params');
    const document = await prisma.knowledgeDocument.findFirst({
      where: {
        id: documentId,
        organizationId: tenant.organizationId,
        deletedAt: null,
      },
      include: {
        uploadedBy: { select: { id: true, name: true } },
        chunks: {
          select: {
            id: true,
            chunkIndex: true,
            content: true,
            tokenCount: true,
            metadata: true,
            createdAt: true,
          },
          orderBy: { chunkIndex: 'asc' },
          take: 100,
        },
      },
    });
    if (!document) throw notFound('Document');
    sendData(res, document);
  }),
);

knowledgeRouter.post(
  '/:documentId/retry',
  requirePermission('knowledge:write'),
  validate({
    params: z.object({
      organizationId: z.string(),
      documentId: z.string().min(1).max(64),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { documentId } = getValidated<{ documentId: string }>(req, 'params');
    const document = await prisma.knowledgeDocument.findFirst({
      where: {
        id: documentId,
        organizationId: tenant.organizationId,
        deletedAt: null,
      },
      select: { id: true, status: true, title: true },
    });
    if (!document) throw notFound('Document');
    if (document.status === 'READY' || document.status === 'PROCESSING') {
      throw conflict('This document is already indexed or processing');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const record = await tx.knowledgeDocument.update({
        where: { id: document.id },
        data: { status: 'UPLOADED', error: null },
        select: { id: true, title: true, status: true },
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'knowledge.ingestion_retried',
        entityType: 'KnowledgeDocument',
        entityId: document.id,
        metadata: { title: document.title },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'document.ingestion.requested',
        aggregateType: 'KnowledgeDocument',
        aggregateId: document.id,
        payload: { documentId: document.id },
      });
      return record;
    });

    await emitOrganizationEvent(tenant.organizationId, 'knowledge.updated', {
      documentId: updated.id,
      status: updated.status,
    });
    sendData(res, updated);
  }),
);

knowledgeRouter.delete(
  '/:documentId',
  requirePermission('knowledge:write'),
  validate({
    params: z.object({
      organizationId: z.string(),
      documentId: z.string().min(1).max(64),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { documentId } = getValidated<{ documentId: string }>(req, 'params');
    const document = await prisma.knowledgeDocument.findFirst({
      where: {
        id: documentId,
        organizationId: tenant.organizationId,
        deletedAt: null,
      },
      select: { id: true, title: true, storageKey: true },
    });
    if (!document) throw notFound('Document');

    await prisma.$transaction(async (tx) => {
      await tx.documentChunk.deleteMany({ where: { documentId: document.id } });
      await tx.knowledgeDocument.update({
        where: { id: document.id },
        data: { deletedAt: new Date(), status: 'FAILED', chunkCount: 0 },
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'knowledge.document_deleted',
        entityType: 'KnowledgeDocument',
        entityId: document.id,
        metadata: { title: document.title },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
    });

    if (document.storageKey) {
      await storage.remove(document.storageKey).catch(() => undefined);
    }
    await emitOrganizationEvent(tenant.organizationId, 'knowledge.updated', {
      documentId: document.id,
      status: 'DELETED',
    });
    res.status(204).end();
  }),
);

function sanitizeFileName(value: string): string {
  const base = basename(value).replace(/[^a-zA-Z0-9._-]+/g, '-');
  return base.slice(-140) || 'document.txt';
}
