import { randomUUID } from 'node:crypto';
import { chunkDocument } from '@virtuaops/ai';
import { prisma, type Prisma } from '@virtuaops/database';
import { extractText } from 'unpdf';
import { embeddings, storage } from '../clients';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { writeAudit } from './support';

const VECTOR_DIMENSIONS = 1536;

function vectorLiteral(embedding: number[]): string {
  if (
    embedding.length !== VECTOR_DIMENSIONS ||
    embedding.some((value) => !Number.isFinite(value))
  ) {
    throw new Error(
      `Embedding has ${embedding.length} dimensions but the database expects ${VECTOR_DIMENSIONS}`,
    );
  }
  return `[${embedding.join(',')}]`;
}

async function extractDocumentText(
  mimeType: string,
  fileName: string,
  buffer: Buffer,
): Promise<string> {
  const isPdf = mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  if (!isPdf) return buffer.toString('utf8');
  const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
  return text;
}

export async function ingestDocument(
  organizationId: string,
  documentId: string,
): Promise<{ chunks: number }> {
  const document = await prisma.knowledgeDocument.findFirst({
    where: { id: documentId, organizationId, deletedAt: null },
  });
  if (!document) return { chunks: 0 };
  if (document.status === 'READY') return { chunks: document.chunkCount };
  if (!document.storageKey) {
    await failDocument(document.id, 'The uploaded file is no longer available');
    return { chunks: 0 };
  }

  await prisma.knowledgeDocument.update({
    where: { id: document.id },
    data: { status: 'PROCESSING', error: null },
  });
  await publishRealtime(organizationId, 'knowledge.updated', {
    documentId: document.id,
    status: 'PROCESSING',
  }).catch(() => undefined);

  try {
    const buffer = await storage.get(document.storageKey);
    const text = (await extractDocumentText(document.mimeType, document.fileName, buffer)).trim();
    if (!text) {
      throw new Error('No selectable text was found. Scanned PDFs need an OCR-enabled document.');
    }

    const chunks = chunkDocument(text);
    if (chunks.length === 0) throw new Error('The document produced no usable text chunks');

    const vectors = await embeddings.embedDocuments(chunks.map((chunk) => chunk.content));
    if (vectors.length !== chunks.length) {
      throw new Error('The embedding provider returned an unexpected number of vectors');
    }

    await prisma.$transaction(async (tx) => {
      await tx.documentChunk.deleteMany({ where: { documentId: document.id } });

      for (const [index, chunk] of chunks.entries()) {
        const vector = vectorLiteral(vectors[index] ?? []);
        const metadata = JSON.stringify({
          heading: chunk.heading,
          fileName: document.fileName,
          chunkIndex: index,
        });

        await tx.$executeRaw`
          INSERT INTO "DocumentChunk"
            ("id", "organizationId", "documentId", "chunkIndex", "content", "tokenCount", "metadata", "embedding", "createdAt")
          VALUES
            (${randomUUID()}, ${organizationId}, ${document.id}, ${index}, ${chunk.content},
             ${chunk.tokenCount}, ${metadata}::jsonb, ${vector}::vector, NOW())
        `;
      }

      await tx.knowledgeDocument.update({
        where: { id: document.id },
        data: {
          status: 'READY',
          chunkCount: chunks.length,
          processedAt: new Date(),
          error: null,
        },
      });

      await writeAudit(tx, {
        organizationId,
        actorType: 'AI',
        action: 'knowledge.document_indexed',
        entityType: 'KnowledgeDocument',
        entityId: document.id,
        metadata: {
          chunks: chunks.length,
          title: document.title,
          fileName: document.fileName,
          embeddingModel: embeddings.model,
        },
      });
    });

    await publishRealtime(organizationId, 'knowledge.updated', {
      documentId: document.id,
      status: 'READY',
      chunkCount: chunks.length,
    }).catch(() => undefined);

    return { chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ err: error, documentId, organizationId }, 'document ingestion failed');
    await failDocument(document.id, message);
    throw error;
  }
}

async function failDocument(documentId: string, message: string): Promise<void> {
  const document = await prisma.knowledgeDocument
    .update({
      where: { id: documentId },
      data: { status: 'FAILED', error: message.slice(0, 1_000) },
      select: { organizationId: true },
    })
    .catch(() => null);

  if (document) {
    await prisma.auditLog
      .create({
        data: {
          organizationId: document.organizationId,
          actorType: 'AI',
          action: 'knowledge.ingestion_failed',
          entityType: 'KnowledgeDocument',
          entityId: documentId,
          metadata: { error: message.slice(0, 500) } as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
    await publishRealtime(document.organizationId, 'knowledge.updated', {
      documentId,
      status: 'FAILED',
    }).catch(() => undefined);
  }
}
