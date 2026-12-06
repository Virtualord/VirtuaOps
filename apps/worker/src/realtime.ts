import {
  REALTIME_EVENT_TYPES,
  createRedisConnection,
  publishRealtimeEvent,
  type RealtimeEventType,
} from '@virtuaops/queue';
import { env } from './config';
import { logger } from './logger';

const realtimeTypes = new Set<string>(REALTIME_EVENT_TYPES);

export function isRealtimeType(type: string): type is RealtimeEventType {
  return realtimeTypes.has(type);
}

let connection: ReturnType<typeof createRedisConnection> | null = null;

export async function publishRealtime(
  organizationId: string,
  type: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!isRealtimeType(type)) return;
  connection ??= createRedisConnection(env.REDIS_URL);
  connection.on('error', (error) => {
    logger.warn({ err: error }, 'realtime Redis connection error');
  });
  await publishRealtimeEvent(connection, { organizationId, type, payload });
}

export async function closeRealtime(): Promise<void> {
  const current = connection;
  connection = null;
  if (current) {
    await current.quit().catch(() => current.disconnect());
  }
}
