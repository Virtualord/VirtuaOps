import { Worker, type Job } from 'bullmq';
import {
  QUEUE_NAMES,
  createRedisConnection,
  type AIWorkflowJob,
  type DocumentIngestionJob,
  type NotificationJob,
} from '@virtuaops/queue';
import { recordQueueJob, withRemoteContext, withSpan } from '@virtuaops/observability';
import { env, observabilityConfig } from './config';
import { logger } from './logger';
import { ingestDocument } from './workflows/ingestion';
import { processApprovalDecision } from './workflows/approval';
import { runInvestigation } from './workflows/investigation';

export interface ConsumersHandle {
  close: () => Promise<void>;
}

function traceparentOf(job: Job): string | undefined {
  const value = (job.data as { traceparent?: unknown } | undefined)?.traceparent;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Runs one BullMQ job inside a span continued from the enqueueing request's
 * traceparent, and records queue processing time/outcome metrics. The
 * error-rate signal comes from the failed counter plus job failure logs.
 */
async function processWithTelemetry<T>(
  queueName: string,
  job: Job,
  run: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();
  const waitMs =
    typeof job.timestamp === 'number' ? Math.max(0, Date.now() - job.timestamp) : undefined;
  const organizationId = (job.data as { organizationId?: unknown } | undefined)?.organizationId;
  return withRemoteContext(traceparentOf(job), () =>
    withSpan(
      `queue.process ${job.name}`,
      async () => {
        try {
          const result = await run();
          recordQueueJob({
            service: observabilityConfig.serviceName,
            queue: queueName,
            jobName: job.name,
            outcome: 'completed',
            durationMs: Math.round(performance.now() - startedAt),
            waitMs,
          });
          return result;
        } catch (error) {
          recordQueueJob({
            service: observabilityConfig.serviceName,
            queue: queueName,
            jobName: job.name,
            outcome: 'failed',
            durationMs: Math.round(performance.now() - startedAt),
            waitMs,
          });
          throw error;
        }
      },
      {
        'queue.name': queueName,
        'queue.job_name': job.name,
        'queue.job_id': String(job.id ?? ''),
        ...(typeof organizationId === 'string' ? { 'organization.id': organizationId } : {}),
      },
    ),
  );
}

export function startConsumers(): ConsumersHandle {
  // BullMQ workers require dedicated blocking connections.
  const connection = createRedisConnection(env.REDIS_URL);

  const workers = [
    new Worker(
      QUEUE_NAMES.aiWorkflows,
      async (job: Job) =>
        processWithTelemetry(QUEUE_NAMES.aiWorkflows, job, async () => {
          if (job.name === 'investigation') {
            const data = job.data as AIWorkflowJob;
            return runInvestigation(data.runId);
          }
          if (job.name === 'approval-decision') {
            const data = job.data as AIWorkflowJob;
            if (!data.approvalId) throw new Error('Approval job is missing its approval id');
            return processApprovalDecision(data.approvalId);
          }
          throw new Error(`Unknown AI workflow job: ${job.name}`);
        }),
      {
        connection,
        concurrency: 4,
        lockDuration: 120_000,
      },
    ),
    new Worker(
      QUEUE_NAMES.documentIngestion,
      async (job: Job) =>
        processWithTelemetry(QUEUE_NAMES.documentIngestion, job, async () => {
          const data = job.data as DocumentIngestionJob;
          return ingestDocument(data.organizationId, data.documentId);
        }),
      {
        connection,
        concurrency: 2,
        lockDuration: 300_000,
      },
    ),
    new Worker(
      QUEUE_NAMES.notifications,
      async (job: Job) =>
        processWithTelemetry(QUEUE_NAMES.notifications, job, async () => {
          const data = job.data as NotificationJob;
          // No email or SMS provider is configured. Persisted in-app
          // notifications and Socket.IO events are the delivered channels.
          logger.info(
            { notificationId: data.notificationId, organizationId: data.organizationId },
            'notification delivery job acknowledged (in-app only)',
          );
          return { delivered: false, channel: 'in-app' };
        }),
      { connection, concurrency: 4 },
    ),
  ];

  for (const worker of workers) {
    worker.on('completed', (job) => {
      logger.debug({ queue: worker.name, jobId: job.id, name: job.name }, 'job completed');
    });
    worker.on('failed', (job, error) => {
      logger.error(
        {
          queue: worker.name,
          jobId: job?.id,
          name: job?.name,
          attemptsMade: job?.attemptsMade,
          err: error,
        },
        'job failed',
      );
    });
    worker.on('error', (error) => {
      logger.error({ queue: worker.name, err: error }, 'worker error');
    });
  }

  return {
    async close() {
      await Promise.allSettled(workers.map((worker) => worker.close()));
      await connection.quit().catch(() => connection.disconnect());
    },
  };
}
