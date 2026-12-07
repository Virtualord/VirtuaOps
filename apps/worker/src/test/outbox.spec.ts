import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@virtuaops/database';
import { relayOutboxBatch } from '../outbox/relay';
import { aiQueue, closeQueues, queueConnection } from '../queues';
import { closeRealtime } from '../realtime';

const organizationId = `test-org-${randomUUID()}`;
const runId = `test-run-${randomUUID()}`;
const ticketId = `test-ticket-${randomUUID()}`;
let eventId = '';

beforeAll(async () => {
  await prisma.organization.create({
    data: {
      id: organizationId,
      name: 'Outbox Test Organization',
      slug: `outbox-test-${randomUUID()}`,
    },
  });
  const event = await prisma.outboxEvent.create({
    data: {
      organizationId,
      type: 'ai.investigation.requested',
      aggregateType: 'AIRun',
      aggregateId: runId,
      payload: { runId, ticketId },
    },
    select: { id: true },
  });
  eventId = event.id;
});

afterAll(async () => {
  await aiQueue
    .getJob(`investigation-${runId}`)
    .then((job) => job?.remove())
    .catch(() => undefined);
  await prisma.outboxEvent.deleteMany({ where: { organizationId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await closeQueues();
  await closeRealtime();
  await prisma.$disconnect();
});

describe('transactional outbox relay', () => {
  it('claims a pending event, publishes realtime and enqueues the investigation', async () => {
    expect(queueConnection.status).toBe('ready');

    const processed = await relayOutboxBatch();
    expect(processed).toBeGreaterThanOrEqual(1);

    const stored = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(stored.status).toBe('PUBLISHED');
    expect(stored.publishedAt).not.toBeNull();

    const job = await aiQueue.getJob(`investigation-${runId}`);
    expect(job).toBeDefined();
    expect(job?.name).toBe('investigation');
    expect(job?.data).toMatchObject({ organizationId, ticketId, runId });
  });

  it('recovers a stale processing claim after a crash', async () => {
    const stale = await prisma.outboxEvent.create({
      data: {
        type: 'test.outbox.recovered',
        aggregateType: 'Test',
        aggregateId: randomUUID(),
        payload: {},
        status: 'PROCESSING',
        availableAt: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });

    await relayOutboxBatch();

    const stored = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: stale.id } });
    expect(stored.status).toBe('PUBLISHED');
    expect(stored.lastError).toBeNull();
  });

  it('does not republish an event that is already published', async () => {
    const publishedAt = (await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } }))
      .publishedAt;
    const processed = await relayOutboxBatch();
    const stored = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(stored.status).toBe('PUBLISHED');
    expect(stored.publishedAt).toEqual(publishedAt);
    expect(processed).toBeGreaterThanOrEqual(0);
  });
});
