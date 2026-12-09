import { prisma } from '@virtuaops/database';
import type { TriageContext, KnowledgeExcerpt } from '@virtuaops/ai';
import { isValidMoney, normalizeMoney } from '@virtuaops/shared';
import { embeddings } from '../clients';

interface KnowledgeRow {
  title: string;
  chunkIndex: number;
  content: string;
  score: number;
}

export interface LoadedTicketContext extends TriageContext {
  ticketId: string;
  ticketStatus: string;
  assigneeId: string | null;
  orderId: string | null;
}

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function searchQuery(context: {
  subject: string;
  description: string;
  category: string;
  orderNumber?: string | null;
  customerName: string;
}): string {
  return [
    context.subject,
    context.category.replaceAll('_', ' '),
    context.orderNumber,
    context.description.slice(0, 900),
  ]
    .filter(Boolean)
    .join('\n');
}

async function retrieveKnowledge(
  organizationId: string,
  query: string,
  limit = 5,
): Promise<KnowledgeExcerpt[]> {
  const vector = `[${(await embeddings.embedQuery(query)).join(',')}]`;
  const rows = await prisma.$queryRaw<KnowledgeRow[]>`
    SELECT
      d."title",
      c."chunkIndex",
      c."content",
      (1 - (c."embedding" <=> ${vector}::vector))::float8 AS "score"
    FROM "DocumentChunk" AS c
    INNER JOIN "KnowledgeDocument" AS d ON d."id" = c."documentId"
    WHERE c."organizationId" = ${organizationId}
      AND c."embedding" IS NOT NULL
      AND d."deletedAt" IS NULL
      AND d."status" = 'READY'
    ORDER BY c."embedding" <=> ${vector}::vector
    LIMIT ${limit}
  `;

  return rows.map((row) => ({
    title: row.title,
    chunkIndex: row.chunkIndex,
    excerpt: row.content.slice(0, 800),
    score: Number(row.score),
  }));
}

export async function loadTicketContext(
  organizationId: string,
  ticketId: string,
): Promise<{ context: LoadedTicketContext; query: string }> {
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, organizationId, deletedAt: null },
    include: {
      organization: { select: { name: true, settings: true, currency: true } },
      customer: true,
      order: {
        include: {
          items: true,
          shipments: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      },
      messages: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });

  if (!ticket) throw new Error(`Ticket ${ticketId} was not found in this organization`);

  const settings = (ticket.organization.settings ?? {}) as Record<string, unknown>;
  const approvalThreshold =
    typeof settings.approvalThreshold === 'string' && isValidMoney(settings.approvalThreshold)
      ? normalizeMoney(settings.approvalThreshold)
      : '10000.00';

  const shipment = ticket.order?.shipments[0] ?? null;
  const messages = ticket.messages.slice().reverse();
  const query = searchQuery({
    subject: ticket.subject,
    description: ticket.description,
    category: ticket.category,
    orderNumber: ticket.order?.orderNumber,
    customerName: ticket.customer.name,
  });
  return {
    query,
    context: {
      ticketId: ticket.id,
      ticketStatus: ticket.status,
      assigneeId: ticket.assigneeId,
      orderId: ticket.order?.id ?? null,
      organization: {
        name: ticket.organization.name,
        approvalThreshold,
        currency: ticket.organization.currency,
      },
      ticket: {
        number: ticket.number,
        subject: ticket.subject,
        description: ticket.description,
        category: ticket.category,
        priority: ticket.priority,
        createdAt: ticket.createdAt.toISOString(),
        messages: messages.map((message) => ({
          authorType: message.authorType,
          body: message.body,
          createdAt: message.createdAt.toISOString(),
        })),
      },
      customer: {
        name: ticket.customer.name,
        email: ticket.customer.email,
        status: ticket.customer.status,
        tags: ticket.customer.tags,
      },
      order: ticket.order
        ? {
            orderNumber: ticket.order.orderNumber,
            status: ticket.order.status,
            total: ticket.order.total.toString(),
            currency: ticket.order.currency,
            placedAt: ticket.order.placedAt.toISOString(),
            items: ticket.order.items.map((item) => ({
              name: item.nameSnapshot,
              sku: item.skuSnapshot,
              quantity: item.quantity,
              unitPrice: item.unitPrice.toString(),
            })),
            shippingAddress: ticket.order.shippingAddress,
            notes: ticket.order.notes,
          }
        : null,
      shipment: shipment
        ? {
            carrier: shipment.carrier,
            trackingNumber: shipment.trackingNumber,
            status: shipment.status,
            estimatedDeliveryAt: toIso(shipment.estimatedDeliveryAt),
            lastLocation: shipment.lastLocation,
            latestEvents: Array.isArray(shipment.events)
              ? (shipment.events as TriageContext['shipment'] extends null
                  ? never
                  : NonNullable<TriageContext['shipment']>['latestEvents'])
              : [],
          }
        : null,
      knowledge: [],
    },
  };
}

export { retrieveKnowledge };
