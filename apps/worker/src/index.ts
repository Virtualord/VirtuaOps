import { prisma } from '@virtuaops/database';
import { env } from './config';
import { logger } from './logger';
import { startConsumers } from './consumers';
import { startOutboxRelay } from './outbox/relay';
import { closeQueues } from './queues';
import { closeRealtime } from './realtime';

async function main(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;

  const consumers = startConsumers();
  const relay = startOutboxRelay();

  logger.info(
    {
      environment: env.NODE_ENV,
      aiProvider: env.AI_PROVIDER,
      embeddingProvider: env.EMBEDDING_PROVIDER,
    },
    'VirtuaOps worker started',
  );

  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'worker shutting down');

    const forceExit = setTimeout(() => {
      logger.error('worker shutdown timed out');
      process.exit(1);
    }, 20_000);
    forceExit.unref();

    try {
      await relay.stop();
      await consumers.close();
      await closeQueues();
      await closeRealtime();
      await prisma.$disconnect();
      clearTimeout(forceExit);
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, 'worker shutdown failed');
      process.exit(1);
    }
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'unhandled promise rejection');
  });
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'uncaught exception');
    void shutdown('uncaughtException');
  });
}

main().catch((error) => {
  logger.fatal({ err: error }, 'failed to start the worker');
  process.exit(1);
});
