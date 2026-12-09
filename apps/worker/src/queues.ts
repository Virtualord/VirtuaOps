import type Redis from 'ioredis';
import { createQueue, createRedisConnection, QUEUE_NAMES } from '@virtuaops/queue';
import { env } from './config';

export const queueConnection: Redis = createRedisConnection(env.REDIS_URL);

export const aiQueue = createQueue(QUEUE_NAMES.aiWorkflows, queueConnection, {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 2_000 },
  removeOnFail: { age: 604_800, count: 5_000 },
});

export const ingestionQueue = createQueue(QUEUE_NAMES.documentIngestion, queueConnection, {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 604_800, count: 2_000 },
});

export const notificationQueue = createQueue(QUEUE_NAMES.notifications, queueConnection, {
  attempts: 2,
  backoff: { type: 'fixed', delay: 2_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
});

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([aiQueue.close(), ingestionQueue.close(), notificationQueue.close()]);
  await queueConnection.quit().catch(() => queueConnection.disconnect());
}
