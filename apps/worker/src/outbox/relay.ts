import { prisma } from '@virtuaops/database';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { aiQueue, ingestionQueue, notificationQueue } from '../queues';

const BATCH_SIZE = 25;
const MAX_ATTEMPTS = 8;
const POLL_INTERVAL_MS = 750;

interface ClaimedEvent {
  id: string;
  organizationId: string | null;
  type: string;
  payload: unknown;
  attempts: number;
  aggregateId: string;
  aggregateType: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringField(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

async function routeEvent(event: ClaimedEvent): Promise<void> {
  const payload = asRecord(event.payload);

  if (event.organizationId) {
    await publishRealtime(event.organizationId, event.type, {
      ...payload,
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
    });
  }

  switch (event.type) {
    case 'ai.investigation.requested': {
      const runId = stringField(payload, 'runId') ?? event.aggregateId;
      const ticketId = stringField(payload, 'ticketId');
      if (!event.organizationId || !ticketId) {
        throw new Error('Investigation event is missing its organization or ticket');
      }
      await aiQueue.add(
        'investigation',
        {
          organizationId: event.organizationId,
          ticketId,
          runId,
        },
        { jobId: `investigation-${runId}` },
      );
      return;
    }
    case 'document.ingestion.requested': {
      const documentId = stringField(payload, 'documentId') ?? event.aggregateId;
      if (!event.organizationId) throw new Error('Ingestion event is missing its organization');
      await ingestionQueue.add(
        'ingest',
        { organizationId: event.organizationId, documentId },
        { jobId: `ingest-${documentId}` },
      );
      return;
    }
    case 'approval.approved':
    case 'approval.rejected': {
      const approvalId = stringField(payload, 'approvalId') ?? event.aggregateId;
      const ticketId = stringField(payload, 'ticketId');
      if (!event.organizationId || !ticketId) {
        throw new Error('Approval event is missing its organization or ticket');
      }
      await aiQueue.add(
        'approval-decision',
        {
          organizationId: event.organizationId,
          ticketId,
          runId: stringField(payload, 'runId') ?? '',
          approvalId,
        },
        { jobId: `approval-${approvalId}-${event.id}` },
      );
      return;
    }
    case 'notification.created': {
      const notificationId = stringField(payload, 'notificationId') ?? event.aggregateId;
      if (!event.organizationId) throw new Error('Notification event is missing its organization');
      await notificationQueue.add(
        'deliver',
        { organizationId: event.organizationId, notificationId },
        { jobId: `notification-${notificationId}`, attempts: 2 },
      );
      return;
    }
    default:
      return;
  }
}

async function markPublished(id: string): Promise<void> {
  await prisma.outboxEvent.update({
    where: { id },
    data: { status: 'PUBLISHED', publishedAt: new Date(), lastError: null },
  });
}

async function markFailed(event: ClaimedEvent, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  if (event.attempts >= MAX_ATTEMPTS) {
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { status: 'FAILED', lastError: message.slice(0, 1_000) },
    });
    logger.error(
      { eventId: event.id, type: event.type, attempts: event.attempts },
      'outbox event exhausted retries',
    );
    return;
  }

  const delaySeconds = Math.min(2 ** event.attempts, 60);
  await prisma.outboxEvent.update({
    where: { id: event.id },
    data: {
      status: 'PENDING',
      lastError: message.slice(0, 1_000),
      availableAt: new Date(Date.now() + delaySeconds * 1_000),
    },
  });
}

export async function relayOutboxBatch(): Promise<number> {
  const events = await prisma.$queryRaw<ClaimedEvent[]>`
    WITH claimed AS (
      SELECT "id"
      FROM "OutboxEvent"
      WHERE "status" = 'PENDING' AND "availableAt" <= NOW()
      ORDER BY "createdAt" ASC
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "OutboxEvent" AS o
    SET "status" = 'PROCESSING', "attempts" = o."attempts" + 1
    FROM claimed
    WHERE o."id" = claimed."id"
    RETURNING
      o."id",
      o."organizationId",
      o."type",
      o."payload",
      o."attempts",
      o."aggregateId",
      o."aggregateType"
  `;

  for (const event of events) {
    try {
      await routeEvent(event);
      await markPublished(event.id);
    } catch (error) {
      logger.warn(
        { err: error, eventId: event.id, type: event.type },
        'outbox event publication failed',
      );
      await markFailed(event, error);
    }
  }

  return events.length;
}

export interface OutboxRelay {
  stop: () => Promise<void>;
  runOnce: () => Promise<number>;
}

export function startOutboxRelay(): OutboxRelay {
  let stopped = false;
  let running = false;
  let timer: NodeJS.Timeout | undefined;

  const schedule = (delay = POLL_INTERVAL_MS) => {
    if (stopped) return;
    timer = setTimeout(() => {
      void tick();
    }, delay);
    timer.unref();
  };

  const tick = async () => {
    if (stopped || running) return;
    running = true;
    try {
      let processed = 0;
      for (let batch = 0; batch < 5; batch += 1) {
        const count = await relayOutboxBatch();
        processed += count;
        if (count < BATCH_SIZE) break;
      }
      processedWasEmpty = processed === 0;
      if (processed > 0) {
        logger.info({ processed }, 'outbox batch published');
      }
    } catch (error) {
      logger.error({ err: error }, 'outbox relay tick failed');
    } finally {
      running = false;
      schedule(processedWasEmpty ? POLL_INTERVAL_MS : 50);
    }
  };

  // Kept in closure scope so the next poll can run promptly after a busy batch.
  let processedWasEmpty = true;

  schedule(0);

  return {
    runOnce: async () => {
      const count = await relayOutboxBatch();
      processedWasEmpty = count === 0;
      return count;
    },
    stop: async () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
      // Wait briefly for an in-flight batch so shutdown does not abandon work.
      const deadline = Date.now() + 5_000;
      while (running && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    },
  };
}
