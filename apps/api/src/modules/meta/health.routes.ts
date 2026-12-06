import { Router } from 'express';
import Redis from 'ioredis';
import { prisma } from '@virtuaops/database';
import { env } from '../../config';
import { asyncHandler } from '../../http/async';
import { sendData } from '../../http/respond';

export const healthRouter = Router();

healthRouter.get('/live', (_req, res) => {
  sendData(res, {
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get(
  '/ready',
  asyncHandler(async (_req, res) => {
    const checks: Record<string, { status: 'ok' | 'error'; latencyMs: number; error?: string }> =
      {};

    const databaseStarted = performance.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = {
        status: 'ok',
        latencyMs: Math.round(performance.now() - databaseStarted),
      };
    } catch {
      checks.database = {
        status: 'error',
        latencyMs: Math.round(performance.now() - databaseStarted),
        error: 'PostgreSQL is unavailable',
      };
    }

    const redisStarted = performance.now();
    const redis = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 1_500,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    redis.on('error', () => undefined);
    try {
      await redis.connect();
      await redis.ping();
      checks.redis = { status: 'ok', latencyMs: Math.round(performance.now() - redisStarted) };
    } catch {
      checks.redis = {
        status: 'error',
        latencyMs: Math.round(performance.now() - redisStarted),
        error: 'Redis is unavailable',
      };
    } finally {
      redis.disconnect();
    }

    const ready = Object.values(checks).every((check) => check.status === 'ok');
    res.status(ready ? 200 : 503).json({
      data: {
        status: ready ? 'ready' : 'degraded',
        checks,
        timestamp: new Date().toISOString(),
      },
    });
  }),
);

healthRouter.get('/version', (_req, res) => {
  sendData(res, {
    name: 'virtuaops-api',
    version: process.env.npm_package_version ?? '0.1.0',
    gitSha: process.env.GIT_SHA ?? 'dev',
    environment: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
    embeddingProvider: env.EMBEDDING_PROVIDER,
  });
});
