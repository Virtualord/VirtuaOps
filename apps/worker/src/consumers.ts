import { Worker, type Job } from 'bullmq';
import {
  QUEUE_NAMES,
  createRedisConnection,
  type AIWorkflowJob,
  type DocumentIngestionJob,
  type NotificationJob,
} from '@virtuaops/queue';
import { env } from './config';
import { logger } from './logger';
import { ingestDocument } from './workflows/ingestion';
import { processApprovalDecision } from './workflows/approval';
import { runInvestigation } from './workflows/investigation';

export interface ConsumersHandle {
  close: () => Promise<void>;
}

export function startConsumers(): ConsumersHandle {
  // BullMQ workers require dedicated blocking connections.
  const connection = createRedisConnection(env.REDIS_URL);

  const workers = [
    new Worker(
      QUEUE_NAMES.aiWorkflows,
      async (job: Job) => {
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
      },
      {
        connection,
        concurrency: 4,
        lockDuration: 120_000,
      },
    ),
    new Worker(
      QUEUE_NAMES.documentIngestion,
      async (job: Job) => {
        const data = job.data as DocumentIngestionJob;
        return ingestDocument(data.organizationId, data.documentId);
      },
      {
        connection,
        concurrency: 2,
        lockDuration: 300_000,
      },
    ),
    new Worker(
      QUEUE_NAMES.notifications,
      async (job: Job) => {
        const data = job.data as NotificationJob;
        // No email or SMS provider is configured. Persisted in-app
        // notifications and Socket.IO events are the delivered channels.
        logger.info(
          { notificationId: data.notificationId, organizationId: data.organizationId },
          'notification delivery job acknowledged (in-app only)',
        );
        return { delivered: false, channel: 'in-app' };
      },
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
