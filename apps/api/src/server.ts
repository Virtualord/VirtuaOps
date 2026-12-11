import { createServer } from 'node:http';
import { prisma } from '@virtuaops/database';
import { createApp } from './app';
import { env } from './config';
import { logger } from './logger';
import { initRealtime } from './realtime';
import { initObservability } from '@virtuaops/observability';
import { observabilityConfig } from './middleware/observability';

async function main(): Promise<void> {
  const observability = initObservability(observabilityConfig());
  const app = createApp();
  const httpServer = createServer(app);
  const realtime = initRealtime(httpServer);

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(env.API_PORT, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  logger.info(
    {
      port: env.API_PORT,
      environment: env.NODE_ENV,
      aiProvider: env.AI_PROVIDER,
      embeddingProvider: env.EMBEDDING_PROVIDER,
    },
    'VirtuaOps API listening',
  );

  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');

    const forceExit = setTimeout(() => {
      logger.error('graceful shutdown timed out');
      process.exit(1);
    }, 15_000);
    forceExit.unref();

    try {
      await realtime.close();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
        // Close idle keep-alive sockets so the server can drain quickly.
        httpServer.closeIdleConnections();
      });
      await prisma.$disconnect();
      await observability.shutdown().catch(() => undefined);
      clearTimeout(forceExit);
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, 'shutdown failed');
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
  logger.fatal({ err: error }, 'failed to start the API');
  process.exit(1);
});
