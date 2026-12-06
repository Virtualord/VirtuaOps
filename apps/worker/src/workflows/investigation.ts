import { formatCurrency, type TicketStatus } from '@virtuaops/shared';
import { prisma, type ApprovalType, type Prisma } from '@virtuaops/database';
import { ai } from '../clients';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { runInvestigationGraph } from './investigation-graph';
import { approvalReviewers, notifyUser, publishNotification, writeAudit } from './support';

const TERMINAL_TICKET_STATUSES: TicketStatus[] = ['RESOLVED', 'CLOSED'];

function approvalTypeFor(action: string): ApprovalType | null {
  switch (action) {
    case 'REFUND':
      return 'REFUND';
    case 'RESHIPMENT':
      return 'RESHIPMENT';
    case 'SEND_RESPONSE':
      return 'SEND_RESPONSE';
    default:
      return null;
  }
}

function approvalTitle(input: {
  action: string;
  amountCents: number | null;
  currency: string;
  orderNumber: string | null;
  ticketNumber: number;
}): string {
  if (input.action === 'REFUND') {
    return `Refund ${formatCurrency(input.amountCents ?? 0, input.currency)} for ${
      input.orderNumber ?? `ticket #${input.ticketNumber}`
    }`;
  }
  if (input.action === 'RESHIPMENT') {
    return `Priority reshipment for ${input.orderNumber ?? `ticket #${input.ticketNumber}`}`;
  }
  return `Send response for ticket #${input.ticketNumber}`;
}

export interface InvestigationResult {
  skipped?: boolean;
  reason?: string;
  approvalId?: string;
}

export async function runInvestigation(runId: string): Promise<InvestigationResult> {
  const run = await prisma.aIRun.findUnique({
    where: { id: runId },
    include: {
      ticket: {
        include: {
          organization: { select: { settings: true } },
        },
      },
    },
  });

  if (!run) return { skipped: true, reason: 'run_not_found' };
  if (!run.ticketId || !run.ticket) return { skipped: true, reason: 'ticket_not_found' };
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

  try {
    const result = await runInvestigationGraph({
      organizationId,
      ticketId: ticket.id,
      runId: run.id,
      threadId: run.threadId,
    });

    const { triage, context } = result;
    const action = triage.recommendation.action;
    const approvalType = approvalTypeFor(action);
    const requiresApproval =
      Boolean(approvalType) &&
      (triage.recommendation.approvalRequired || action === 'REFUND' || action === 'RESHIPMENT');

    const amountCents = triage.recommendation.amountCents ?? context.order?.totalCents ?? null;
    const currency = context.order?.currency ?? 'USD';
    const title = approvalTitle({
      action,
      amountCents,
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
                amountCents,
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

    return { approvalId: finished.approvalId };
  } catch (error) {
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
