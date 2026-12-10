import { Queue, type JobsOptions } from 'bullmq';
import Redis from 'ioredis';

export const QUEUE_NAMES = {
  aiWorkflows: 'ai-workflows',
  documentIngestion: 'document-ingestion',
  notifications: 'notifications',
  ticketProcessing: 'ticket-processing',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const REALTIME_CHANNEL = 'virtuaops:realtime';

export const REALTIME_EVENT_TYPES = [
  'ticket.created',
  'ticket.updated',
  'ticket.assigned',
  'message.created',
  'ai.run.started',
  'ai.run.progress',
  'ai.run.completed',
  'ai.run.failed',
  'approval.pending',
  'approval.approved',
  'approval.rejected',
  'notification.created',
  'knowledge.updated',
  'order.updated',
  'customer.updated',
] as const;

export type RealtimeEventType = (typeof REALTIME_EVENT_TYPES)[number];

export interface RealtimeEvent {
  organizationId: string;
  type: RealtimeEventType;
  payload: Record<string, unknown>;
  emittedAt: string;
}

export function createRedisConnection(url: string): Redis {
  return new Redis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    connectTimeout: 10_000,
  });
}

export async function publishRealtimeEvent(
  connection: Redis,
  event: Omit<RealtimeEvent, 'emittedAt'>,
): Promise<void> {
  const payload: RealtimeEvent = { ...event, emittedAt: new Date().toISOString() };
  await connection.publish(REALTIME_CHANNEL, JSON.stringify(payload));
}

export function createQueue(
  name: QueueName,
  connection: Redis,
  defaultJobOptions: JobsOptions = {},
): Queue {
  return new Queue(name, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1_000 },
      removeOnComplete: { age: 60 * 60 * 24, count: 1_000 },
      removeOnFail: { age: 60 * 60 * 24 * 7, count: 5_000 },
      ...defaultJobOptions,
    },
  });
}

export interface AIWorkflowJob {
  organizationId: string;
  ticketId: string;
  runId: string;
  approvalId?: string;
  attempt?: number;
  /** W3C traceparent propagated from the enqueueing request, if any. */
  traceparent?: string;
}

export interface DocumentIngestionJob {
  organizationId: string;
  documentId: string;
  traceparent?: string;
}

export interface NotificationJob {
  organizationId: string;
  notificationId: string;
  traceparent?: string;
}
