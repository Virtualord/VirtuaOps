import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { prisma } from '@virtuaops/database';
import {
  REALTIME_CHANNEL,
  createRedisConnection,
  publishRealtimeEvent,
  type RealtimeEvent,
  type RealtimeEventType,
} from '@virtuaops/queue';
import type Redis from 'ioredis';
import { env } from './config';
import { logger } from './logger';
import { parseCookieHeader, verifyAccessToken } from './auth/tokens';

let io: SocketServer | null = null;
let publisher: Redis | null = null;
let subscriber: Redis | null = null;

export interface RealtimeHandle {
  close: () => Promise<void>;
}

function waitForReady(connection: Redis, label: string): Promise<void> {
  if (connection.status === 'ready') return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`${label} Redis connection was not ready in time`));
    }, 5_000);
    timer.unref();

    const cleanup = () => {
      clearTimeout(timer);
      connection.off('ready', onReady);
      connection.off('error', onError);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    connection.once('ready', onReady);
    connection.once('error', onError);
  });
}

async function joinOrganization(socket: Socket, organizationId: string): Promise<boolean> {
  const userId = socket.data.userId as string | undefined;
  if (!userId) return false;
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    select: { status: true, organization: { select: { deletedAt: true } } },
  });
  if (membership?.status !== 'ACTIVE' || membership.organization.deletedAt) {
    return false;
  }

  for (const room of socket.rooms) {
    if (room.startsWith('org:')) await socket.leave(room);
  }
  await socket.join(`org:${organizationId}`);
  socket.data.organizationId = organizationId;
  return true;
}

export function initRealtime(httpServer: HttpServer): RealtimeHandle {
  const allowedOrigins = [env.WEB_URL, 'http://localhost:3000', 'http://127.0.0.1:3000'].filter(
    Boolean,
  );

  io = new SocketServer(httpServer, {
    path: '/socket.io',
    cors: { origin: allowedOrigins, credentials: true },
    serveClient: false,
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = cookies.vo_access;
      if (!token) {
        next(new Error('unauthorized'));
        return;
      }
      const { userId } = await verifyAccessToken(token);
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);

    socket.on('organization:subscribe', async (organizationId: unknown, ack?: unknown) => {
      const joined =
        typeof organizationId === 'string' &&
        (await joinOrganization(socket, organizationId).catch(() => false));
      if (typeof ack === 'function') ack({ ok: joined });
    });

    const initialOrganization = socket.handshake.query.organizationId;
    if (typeof initialOrganization === 'string') {
      void joinOrganization(socket, initialOrganization).catch(() => false);
    }

    socket.on('disconnect', () => {
      socket.data.organizationId = undefined;
    });
  });

  const url = env.REDIS_URL;
  publisher = createRedisConnection(url);
  subscriber = createRedisConnection(url);

  publisher.on('error', (error) => {
    logger.warn({ err: error }, 'realtime Redis publisher error');
  });
  subscriber.on('error', (error) => {
    logger.warn({ err: error }, 'realtime Redis subscriber error');
  });

  void (async () => {
    const publisherConnection = publisher;
    const subscriberConnection = subscriber;
    if (!publisherConnection || !subscriberConnection) return;

    try {
      // The connections auto-connect on creation, so wait for readiness
      // rather than calling connect() again.
      await Promise.all([
        waitForReady(publisherConnection, 'publisher'),
        waitForReady(subscriberConnection, 'subscriber'),
      ]);
      if (!io) return;

      io.adapter(createAdapter(publisherConnection, subscriberConnection));
      await subscriberConnection.subscribe(REALTIME_CHANNEL);
      subscriberConnection.on('message', (channel, message) => {
        if (channel !== REALTIME_CHANNEL) return;
        try {
          const event = JSON.parse(message) as RealtimeEvent;
          io?.to(`org:${event.organizationId}`).emit(event.type, event.payload);
        } catch (error) {
          logger.warn({ err: error }, 'invalid realtime event');
        }
      });
      logger.info('realtime Redis adapter connected');
    } catch (error) {
      logger.warn({ err: error }, 'realtime running without Redis adapter');
    }
  })();

  return {
    async close() {
      await io?.close();
      io = null;
      await Promise.allSettled([
        publisher?.quit() ?? Promise.resolve(),
        subscriber?.quit() ?? Promise.resolve(),
      ]);
      publisher = null;
      subscriber = null;
    },
  };
}

/**
 * Publishes through Redis when available so every API replica receives it.
 * Falls back to the local Socket.IO server during startup or Redis outages.
 */
export async function emitOrganizationEvent(
  organizationId: string,
  type: RealtimeEventType,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    if (publisher?.status === 'ready') {
      await publishRealtimeEvent(publisher, { organizationId, type, payload });
      return;
    }
  } catch (error) {
    logger.warn({ err: error }, 'realtime publish failed; emitting locally');
  }
  io?.to(`org:${organizationId}`).emit(type, payload);
}
