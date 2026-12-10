import { type TicketStatus } from '@virtuaops/shared';
import { prisma, type Prisma } from '@virtuaops/database';
import { ai } from '../clients';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import {
  resumeInvestigationGraph,
  runInvestigationGraph,
  type InvestigationGraphInput,
} from './investigation-graph';
import { recordAiRun } from '@virtuaops/observability';
import { observabilityConfig } from '../config';
import { approvalRequirementFor, approvalTitle } from './approval-proposal';
import { approvalReviewers, notifyUser, publishNotification, writeAudit } from './support';

const TERMINAL_TICKET_STATUSES: TicketStatus[] = ['RESOLVED', 'CLOSED'];
const STALE_RESUME_MS = 120_000;

type LoadedRun = NonNullable<Awaited<ReturnType<typeof loadRun>>>;

async function loadRun(runId: string) {
  return prisma.aIRun.findUnique({
    where: { id: runId },
    include: {
      ticket: {
        include: {
          organization: { select: { settings: true } },
        },
      },
    },
  });
}

async function latestApprovalForRun(runId: string, organizationId: string) {
  return prisma.approval.findFirst({
    where: { runId, organizationId },
    select: { id: true, status: true, decisionNote: true, type: true },
    orderBy: { requestedAt: 'desc' },
  });
}

function isTerminalApprovalStatus(status: string): status is 'EXECUTED' | 'REJECTED' {
  return status === 'EXECUTED' || status === 'REJECTED';
}

/**
 * Resumes a graph that paused at the approval interrupt. The database
 * approval is the source of truth: resume only happens for EXECUTED or
 * REJECTED approvals, the claim prevents duplicate resumes, and a graph
 * that already completed returns without replaying any node.
 */
async function resumeAfterApproval(run: LoadedRun): Promise<InvestigationResult> {
  const ticket = run.ticket!;
  const approval = await latestApprovalForRun(run.id, run.organizationId);
  if (!approval || !isTerminalApprovalStatus(approval.status)) {
    return { skipped: true, reason: 'approval_pending' };
  }

  let claimed = await prisma.aIRun.updateMany({
    where: { id: run.id, status: 'WAITING_FOR_APPROVAL' },
    data: { status: 'RUNNING', currentStep: 'resuming_after_approval' },
  });
  if (
    claimed.count !== 1 &&
    run.status === 'RUNNING' &&
    run.currentStep === 'resuming_after_approval'
  ) {
    // A previous worker may have died mid-resume. Reclaim only a stale
    // claim, optimistically keyed on the timestamp we just read.
    const stale = Date.now() - run.updatedAt.getTime() > STALE_RESUME_MS;
    if (!stale) return { skipped: true, reason: 'resume_in_progress' };
    claimed = await prisma.aIRun.updateMany({
      where: {
        id: run.id,
        status: 'RUNNING',
        currentStep: 'resuming_after_approval',
        updatedAt: run.updatedAt,
      },
      data: { currentStep: 'resuming_after_approval', updatedAt: new Date() },
    });
  }
  if (claimed.count !== 1) return { skipped: true, reason: 'run_already_claimed' };

  const graphInput: InvestigationGraphInput = {
    organizationId: run.organizationId,
    ticketId: ticket.id,
    runId: run.id,
    threadId: run.threadId,
  };
  const result = await resumeInvestigationGraph(graphInput, {
    approvalId: approval.id,
    status: approval.status,
    decisionNote: approval.decisionNote ?? null,
  });

  if (result.status === 'interrupted') {
    await prisma.aIRun.updateMany({
      where: { id: run.id, status: 'RUNNING' },
      data: { status: 'WAITING_FOR_APPROVAL', currentStep: 'waiting_for_approval' },
    });
    return { skipped: true, reason: 'approval_pending' };
  }

  const outcome = approval.status === 'EXECUTED' ? 'approval_executed' : 'approval_rejected';
  await prisma.aIRun.updateMany({
    where: { id: run.id, status: 'RUNNING' },
    data: {
      status: 'COMPLETED',
      currentStep: outcome,
      completedAt: new Date(),
      output: {
        ...((run.output ?? {}) as Record<string, unknown>),
        outcome,
        approvalId: approval.id,
        approvalStatus: approval.status,
        resumedAfterApproval: true,
        alreadyCompletedGraph: Boolean(result.alreadyCompleted),
      } as Prisma.InputJsonValue,
    },
  });

  await publishRealtime(run.organizationId, 'ai.run.completed', {
    runId: run.id,
    ticketId: ticket.id,
    status: 'COMPLETED',
    step: outcome,
    approvalId: approval.id,
  }).catch((error: unknown) => {
    logger.warn({ err: error, runId: run.id }, 'failed to publish resumed run completion');
  });

  return { approvalId: approval.id };
}

export interface InvestigationResult {
  skipped?: boolean;
  reason?: string;
  approvalId?: string;
}

export async function runInvestigation(runId: string): Promise<InvestigationResult> {
  const run = await loadRun(runId);

  if (!run) return { skipped: true, reason: 'run_not_found' };
  if (!run.ticketId || !run.ticket) return { skipped: true, reason: 'ticket_not_found' };

  // Durable resume: a run paused at the approval interrupt continues from
  // its persisted checkpoint once the database approval is terminal. A
  // RUNNING run whose approval already executed (crash mid-resume) takes
  // the same path instead of restarting the investigation.
  if (run.status === 'WAITING_FOR_APPROVAL') {
    return resumeAfterApproval(run);
  }
  if (run.status === 'RUNNING') {
    const approval = await latestApprovalForRun(run.id, run.organizationId);
    if (approval && isTerminalApprovalStatus(approval.status)) {
      return resumeAfterApproval(run);
    }
  }
  if (run.status !== 'QUEUED' && run.status !== 'RUNNING') {
    return { skipped: true, reason: `status_${run.status}` };
  }

  const claimed = await prisma.aIRun.updateMany({
    where: { id: run.id, status: { in: ['QUEUED', 'RUNNING'] } },
    data: {
      status: 'RUNNING',
      currentStep: 'starting',
      startedAt: run.startedAt ?? new Date(),
      model: ai.model,
      error: null,
    },
  });
  if (claimed.count !== 1) {
    return { skipped: true, reason: 'run_already_claimed' };
  }

  const ticket = run.ticket;
  const organizationId = run.organizationId;

  await publishRealtime(organizationId, 'ai.run.started', {
    runId: run.id,
    ticketId: ticket.id,
    model: ai.model,
  }).catch((error: unknown) => {
    logger.warn({ err: error, runId: run.id }, 'failed to publish run start');
  });

  const executionStartedAt = performance.now();
  try {
    const graphResult = await runInvestigationGraph({
      organizationId,
      ticketId: ticket.id,
      runId: run.id,
      threadId: run.threadId,
    });

    // An interrupted result means the graph persisted its state and paused
    // for approval. The approval row was created idempotently inside the
    // graph; the transaction below finds it by idempotency key and records
    // the waiting state without duplicating anything.
    const interrupted = graphResult.status === 'interrupted';
    const triage = graphResult.triage;
    const context = graphResult.context;
    if (!triage || !context) {
      throw new Error('Investigation graph finished without a triage result');
    }
    const action = triage.recommendation.action;
    const requirement = approvalRequirementFor(triage);
    const approvalType = requirement.approvalType;
    const requiresApproval = interrupted ? true : requirement.requiresApproval;

    const amount = triage.recommendation.amount ?? context.order?.total ?? null;
    const currency = context.order?.currency ?? context.organization.currency;
    const title = approvalTitle({
      action,
      amount,
      currency,
      orderNumber: context.order?.orderNumber ?? null,
      ticketNumber: ticket.number,
    });

    const notificationIds: string[] = [];

    const finished = await prisma.$transaction(async (tx) => {
      const evidence: Prisma.InputJsonValue = [
        ...context.knowledge.map((item) => ({
          type: 'policy',
          title: item.title,
          chunkIndex: item.chunkIndex,
          excerpt: item.excerpt,
          score: Number(item.score.toFixed(4)),
        })),
        ...triage.analysis.findings.map((finding) => ({
          type: 'finding',
          title: 'Investigation finding',
          text: finding,
        })),
      ];

      let approval: { id: string } | null = null;
      if (requiresApproval && approvalType) {
        const existing = await tx.approval.findUnique({
          where: { idempotencyKey: `ai-run:${run.id}` },
          select: { id: true, status: true },
        });
        if (existing) {
          approval = { id: existing.id };
        } else {
          approval = await tx.approval.create({
            data: {
              organizationId,
              ticketId: ticket.id,
              runId: run.id,
              type: approvalType,
              risk: approvalType === 'REFUND' || approvalType === 'RESHIPMENT' ? 'HIGH' : 'MEDIUM',
              title,
              description: triage.recommendation.rationale.slice(0, 500),
              proposedAction: {
                action,
                amount,
                currency,
                orderId: context.order ? (ticket.orderId ?? null) : null,
                orderNumber: context.order?.orderNumber ?? null,
                customerId: ticket.customerId,
                customerName: context.customer.name,
                customerEmail: context.customer.email,
                customerMessage: triage.recommendation.customerMessage,
                rationale: triage.recommendation.rationale,
                externalExecutionAvailable: false,
                citations: triage.citations,
              } as Prisma.InputJsonValue,
              evidence,
              expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1_000),
              idempotencyKey: `ai-run:${run.id}`,
            },
            select: { id: true },
          });
        }
        const reviewers = await approvalReviewers(organizationId, ticket.assigneeId);
        for (const userId of reviewers) {
          notificationIds.push(
            await notifyUser(tx, {
              organizationId,
              userId,
              type: 'APPROVAL_REQUESTED',
              title: `Approval needed: ${title}`,
              body: `Ticket #${ticket.number} — ${ticket.subject}`,
              entityType: 'Approval',
              entityId: approval.id,
            }),
          );
        }
      }

      const message = await tx.message.create({
        data: {
          organizationId,
          ticketId: ticket.id,
          authorType: 'AI',
          visibility: 'INTERNAL',
          body: approval
            ? `AI investigation complete. Proposed customer reply:\n\n${triage.recommendation.customerMessage}\n\nAwaiting human approval before any customer-facing action.`
            : `AI investigation complete. Proposed customer reply:\n\n${triage.recommendation.customerMessage}\n\nNo consequential side effect was executed.`,
          metadata: {
            source: 'ai_investigation',
            runId: run.id,
            action,
            approvalId: approval?.id ?? null,
          } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      if (!approval) {
        const reviewers = await approvalReviewers(organizationId, ticket.assigneeId);
        for (const userId of reviewers) {
          notificationIds.push(
            await notifyUser(tx, {
              organizationId,
              userId,
              type: 'AI_RUN_COMPLETED',
              title: `Investigation complete for #${ticket.number}`,
              body: triage.classification.summary.slice(0, 240),
              entityType: 'AIRun',
              entityId: run.id,
            }),
          );
        }
      }

      const nextStatus: TicketStatus =
        approval && !TERMINAL_TICKET_STATUSES.includes(ticket.status)
          ? 'WAITING_FOR_APPROVAL'
          : ticket.status;

      await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          sentiment: triage.classification.sentiment,
          aiSummary: triage.classification.summary.slice(0, 600),
          ...(nextStatus !== ticket.status ? { status: nextStatus } : {}),
          version: { increment: 1 },
        },
      });

      await tx.aIRun.update({
        where: { id: run.id },
        data: {
          status: approval ? 'WAITING_FOR_APPROVAL' : 'COMPLETED',
          currentStep: approval ? 'waiting_for_approval' : 'completed',
          classification: triage.classification as Prisma.InputJsonValue,
          retrieval: {
            matches: context.knowledge,
          } as unknown as Prisma.InputJsonValue,
          investigation: {
            findings: triage.analysis.findings,
            risks: triage.analysis.risks,
            citations: triage.citations,
          } as Prisma.InputJsonValue,
          proposal: triage.recommendation as Prisma.InputJsonValue,
          output: {
            outcome: approval ? 'approval_pending' : 'completed',
            action,
            approvalId: approval?.id ?? null,
            messageId: message.id,
            summary: triage.classification.summary,
            customerMessage: triage.recommendation.customerMessage,
            externalSideEffect: false,
            graphInterrupted: interrupted,
            toolCalls:
              graphResult.toolRecords.length > 0
                ? graphResult.toolRecords.map((record) => ({
                    toolName: record.toolName,
                    status: record.status,
                    approvalRequired: record.approvalRequired,
                    latencyMs: record.latencyMs,
                  }))
                : [],
          } as Prisma.InputJsonValue,
          completedAt: approval ? null : new Date(),
        },
      });

      await writeAudit(tx, {
        organizationId,
        actorType: 'AI',
        action: 'ai.run.completed',
        entityType: 'AIRun',
        entityId: run.id,
        metadata: {
          ticketId: ticket.id,
          ticketNumber: ticket.number,
          action,
          approvalId: approval?.id ?? null,
          model: ai.model,
        },
      });

      return {
        approvalId: approval?.id,
        messageId: message.id,
        status: approval ? 'WAITING_FOR_APPROVAL' : 'COMPLETED',
      };
    });

    await Promise.allSettled([
      publishRealtime(organizationId, 'ticket.updated', {
        ticketId: ticket.id,
        number: ticket.number,
        reason: 'ai_investigation',
        status: finished.status === 'WAITING_FOR_APPROVAL' ? 'WAITING_FOR_APPROVAL' : ticket.status,
      }),
      publishRealtime(organizationId, 'message.created', {
        ticketId: ticket.id,
        messageId: finished.messageId,
        visibility: 'INTERNAL',
      }),
      ...(finished.approvalId
        ? [
            publishRealtime(organizationId, 'approval.pending', {
              approvalId: finished.approvalId,
              ticketId: ticket.id,
              type: approvalType,
              title,
            }),
            publishRealtime(organizationId, 'ai.run.progress', {
              runId: run.id,
              ticketId: ticket.id,
              status: 'WAITING_FOR_APPROVAL',
              step: 'waiting_for_approval',
            }),
          ]
        : [
            publishRealtime(organizationId, 'ai.run.completed', {
              runId: run.id,
              ticketId: ticket.id,
              status: 'COMPLETED',
              action,
            }),
          ]),
      ...notificationIds.map((id) => publishNotification(id)),
    ]);

    recordAiRun({
      service: observabilityConfig.serviceName,
      provider: ai.name,
      model: ai.model,
      outcome: finished.approvalId ? 'waiting_for_approval' : 'completed',
      durationMs: Math.round(performance.now() - executionStartedAt),
    });

    return { approvalId: finished.approvalId };
  } catch (error) {
    recordAiRun({
      service: observabilityConfig.serviceName,
      provider: ai.name,
      model: ai.model,
      outcome: 'failed',
      durationMs: Math.round(performance.now() - executionStartedAt),
    });
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ err: error, runId: run.id, ticketId: ticket.id }, 'AI investigation failed');

    await prisma.aIRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        currentStep: 'failed',
        error: message.slice(0, 1_000),
        completedAt: new Date(),
      },
    });

    const notificationIds: string[] = [];
    const reviewers = await approvalReviewers(organizationId, ticket.assigneeId).catch(() => []);
    for (const userId of reviewers) {
      const id = await prisma.notification
        .create({
          data: {
            organizationId,
            userId,
            type: 'AI_RUN_FAILED',
            title: `Investigation failed for #${ticket.number}`,
            body: 'The AI investigation could not complete. You can retry it from the ticket.',
            entityType: 'AIRun',
            entityId: run.id,
          },
          select: { id: true },
        })
        .then((notification) => notification.id)
        .catch(() => null);
      if (id) notificationIds.push(id);
    }

    await writeAudit(prisma, {
      organizationId,
      actorType: 'AI',
      action: 'ai.run.failed',
      entityType: 'AIRun',
      entityId: run.id,
      metadata: { ticketId: ticket.id, error: message.slice(0, 500) },
    }).catch(() => undefined);

    await Promise.allSettled([
      publishRealtime(organizationId, 'ai.run.failed', {
        runId: run.id,
        ticketId: ticket.id,
        status: 'FAILED',
        error: 'The investigation could not complete',
      }),
      ...notificationIds.map((id) => publishNotification(id)),
    ]);

    throw error;
  }
}
