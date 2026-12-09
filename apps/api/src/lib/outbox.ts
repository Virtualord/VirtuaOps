import type { Prisma } from '@virtuaops/database';

interface OutboxInput {
  organizationId: string | null;
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.InputJsonValue;
}

/**
 * Writes a durable event in the same transaction as the business mutation.
 * The worker relay publishes it to BullMQ / realtime at least once.
 */
export async function enqueueOutbox(
  tx: Prisma.TransactionClient,
  input: OutboxInput,
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      organizationId: input.organizationId,
      type: input.type,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
    },
  });
}
