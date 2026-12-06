import { prisma, type Approval, type Prisma } from '@virtuaops/database';
import { formatCurrency } from '@virtuaops/shared';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { notifyUser, publishNotification, writeAudit } from './support';

interface ExecutionOutcome {
  status: 'EXECUTED';
  mode: 'internal_demo';
  externalSideEffect: false;
  description: string;
  reference: string;
}

function executionOutcome(approval: Approval): ExecutionOutcome {
  const action = (approval.proposedAction ?? {}) as Record<string, unknown>;
  const amount =
    typeof action.amountCents === 'number'
      ? formatCurrency(
          action.amountCents,
          typeof action.currency === 'string' ? action.currency : 'USD',
        )
      : null;

  switch (approval.type) {
    case 'REFUND':
      return {
        status: 'EXECUTED',
        mode: 'internal_demo',
        externalSideEffect: false,
        description: `Refund ${amount ?? ''} recorded in the internal ledger. No payment provider is configured, so no money moved.`,
        reference: `refund:${approval.id}`,
      };
    case 'RESHIPMENT':
      return {
        status: 'EXECUTED',
        mode: 'internal_demo',
        externalSideEffect: false,
        description:
          'Replacement shipment request recorded internally. No carrier integration is configured, so no label was purchased.',
        reference: `reshipment:${approval.id}`,
      };
    case 'SEND_RESPONSE':
      return {
        status: 'EXECUTED',
        mode: 'internal_demo',
        externalSideEffect: false,
        description:
          'Approved response recorded in the conversation. No email provider is configured, so it was not delivered externally.',
        reference: `response:${approval.id}`,
      };
    default:
      return {
        status: 'EXECUTED',
        mode: 'internal_demo',
        externalSideEffect: false,
        description:
          'Approved action recorded internally. No external provider is configured for this action.',
        reference: `action:${approval.id}`,
      };
  }
}

export interface ApprovalProcessResult {
  skipped?: boolean;
  reason?: string;
  status?: string;
}

async function processApproved(approvalId: string): Promise<ApprovalProcessResult> {
  const approval = await prisma.approval.findUnique({
    where: { id: approvalId },
    include: {
      ticket: { select: { id: true, number: true, subject: true, assigneeId: true, status: true } },
      run: { select: { id: true, status: true, output: true } },
      decidedBy: { select: { id: true, name: true } },
    },
  });
  if (!approval) return { skipped: true, reason: 'not_found' };
  if (approval.status !== 'APPROVED') {
    return { skipped: true, reason: `status_${approval.status}` };
  }

  const claimed = await prisma.approval.updateMany({
    where: { id: approval.id, status: 'APPROVED' },
    data: { status: 'EXECUTING' },
  });
  if (claimed.count !== 1) return { skipped: true, reason: 'already_claimed' };

  const outcome = executionOutcome(approval);
  const notificationIds: string[] = [];
  let messageId: string | undefined;

  try {
    await prisma.$transaction(async (tx) => {
      const toolExecution = await tx.toolExecution.create({
        data: {
          organizationId: approval.organizationId,
          runId: approval.runId,
          toolName: `approval.${approval.type.toLowerCase()}`,
          arguments: approval.proposedAction as Prisma.InputJsonValue,
          result: outcome as unknown as Prisma.InputJsonValue,
          status: 'EXECUTED',
          idempotencyKey: `approval-execution:${approval.id}`,
          startedAt: new Date(),
          completedAt: new Date(),
        },
        select: { id: true },
      });

      const executedAt = new Date();
      await tx.approval.update({
        where: { id: approval.id },
        data: {
          status: 'EXECUTED',
          executedAt,
          executionResult: {
            ...outcome,
            toolExecutionId: toolExecution.id,
            executedAt: executedAt.toISOString(),
          } as unknown as Prisma.InputJsonValue,
          executionError: null,
        },
      });

      if (approval.run) {
        await tx.aIRun.updateMany({
          where: { id: approval.run.id, status: 'WAITING_FOR_APPROVAL' },
          data: {
            status: 'COMPLETED',
            currentStep: 'approval_executed',
            completedAt: executedAt,
            output: {
              ...((approval.run.output ?? {}) as Record<string, unknown>),
              outcome: 'approval_executed',
              approvalId: approval.id,
              execution: outcome,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      await tx.ticket.update({
        where: { id: approval.ticket.id },
        data: {
          ...(approval.ticket.status === 'WAITING_FOR_APPROVAL' ? { status: 'IN_PROGRESS' } : {}),
          version: { increment: 1 },
        },
      });

      const message = await tx.message.create({
        data: {
          organizationId: approval.organizationId,
          ticketId: approval.ticket.id,
          authorType: 'SYSTEM',
          visibility: 'INTERNAL',
          body: `Approval recorded: ${outcome.description} Approved by ${
            approval.decidedBy?.name ?? 'a human reviewer'
          }.`,
          metadata: {
            source: 'approval_execution',
            approvalId: approval.id,
            externalSideEffect: false,
            reference: outcome.reference,
          } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      messageId = message.id;

      await writeAudit(tx, {
        organizationId: approval.organizationId,
        actorType: 'SYSTEM',
        action: 'approval.executed',
        entityType: 'Approval',
        entityId: approval.id,
        metadata: {
          ticketId: approval.ticket.id,
          type: approval.type,
          externalSideEffect: false,
          toolExecutionId: toolExecution.id,
        },
      });

      const recipients = [approval.ticket.assigneeId, approval.requestedById].filter(
        (value, index, array): value is string =>
          typeof value === 'string' &&
          array.indexOf(value) === index &&
          value !== approval.decidedById,
      );
      for (const userId of recipients) {
        notificationIds.push(
          await notifyUser(tx, {
            organizationId: approval.organizationId,
            userId,
            type: 'APPROVAL_DECIDED',
            title: `${approval.title} was executed`,
            body: outcome.description,
            entityType: 'Approval',
            entityId: approval.id,
          }),
        );
      }

      return { toolExecutionId: toolExecution.id };
    });

    await Promise.allSettled([
      publishRealtime(approval.organizationId, 'ticket.updated', {
        ticketId: approval.ticket.id,
        number: approval.ticket.number,
        reason: 'approval_executed',
        status: 'IN_PROGRESS',
      }),
      publishRealtime(approval.organizationId, 'message.created', {
        ticketId: approval.ticket.id,
        messageId,
        visibility: 'INTERNAL',
      }),
      ...(approval.run
        ? [
            publishRealtime(approval.organizationId, 'ai.run.completed', {
              runId: approval.run.id,
              ticketId: approval.ticket.id,
              status: 'COMPLETED',
              step: 'approval_executed',
            }),
          ]
        : []),
      ...notificationIds.map((id) => publishNotification(id)),
    ]);

    return { status: 'EXECUTED' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ err: error, approvalId }, 'approval execution failed');

    await prisma.approval
      .update({
        where: { id: approval.id },
        data: { status: 'FAILED', executionError: message.slice(0, 1_000) },
      })
      .catch(() => undefined);
    if (approval.run) {
      await prisma.aIRun
        .updateMany({
          where: { id: approval.run.id, status: 'WAITING_FOR_APPROVAL' },
          data: {
            status: 'FAILED',
            currentStep: 'approval_failed',
            error: message.slice(0, 1_000),
            completedAt: new Date(),
          },
        })
        .catch(() => undefined);
    }
    await publishRealtime(approval.organizationId, 'ai.run.failed', {
      runId: approval.run?.id ?? null,
      ticketId: approval.ticket.id,
      approvalId,
      status: 'FAILED',
      error: 'The approved action could not be recorded',
    }).catch(() => undefined);
    throw error;
  }
}

async function processRejected(approvalId: string): Promise<ApprovalProcessResult> {
  const approval = await prisma.approval.findUnique({
    where: { id: approvalId },
    include: {
      ticket: { select: { id: true, number: true, subject: true, assigneeId: true, status: true } },
      run: { select: { id: true, status: true, output: true } },
      decidedBy: { select: { id: true, name: true } },
    },
  });
  if (!approval) return { skipped: true, reason: 'not_found' };
  if (approval.status !== 'REJECTED') {
    return { skipped: true, reason: `status_${approval.status}` };
  }

  const notificationIds: string[] = [];
  let messageId: string | undefined;

  await prisma.$transaction(async (tx) => {
    if (approval.run) {
      await tx.aIRun.updateMany({
        where: { id: approval.run.id, status: 'WAITING_FOR_APPROVAL' },
        data: {
          status: 'COMPLETED',
          currentStep: 'approval_rejected',
          completedAt: new Date(),
          output: {
            ...((approval.run.output ?? {}) as Record<string, unknown>),
            outcome: 'approval_rejected',
            approvalId: approval.id,
            decisionNote: approval.decisionNote,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    await tx.ticket.update({
      where: { id: approval.ticket.id },
      data: {
        ...(approval.ticket.status === 'WAITING_FOR_APPROVAL' ? { status: 'IN_PROGRESS' } : {}),
        version: { increment: 1 },
      },
    });

    const message = await tx.message.create({
      data: {
        organizationId: approval.organizationId,
        ticketId: approval.ticket.id,
        authorType: 'SYSTEM',
        visibility: 'INTERNAL',
        body: `Approval rejected by ${approval.decidedBy?.name ?? 'a human reviewer'}. Reason: ${
          approval.decisionNote ?? 'No reason was provided.'
        } No customer-facing action was executed.`,
        metadata: {
          source: 'approval_rejection',
          approvalId: approval.id,
        } as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    messageId = message.id;

    await writeAudit(tx, {
      organizationId: approval.organizationId,
      actorType: 'SYSTEM',
      action: 'approval.rejection_processed',
      entityType: 'Approval',
      entityId: approval.id,
      metadata: {
        ticketId: approval.ticket.id,
        note: approval.decisionNote,
      },
    });

    const recipients = [approval.ticket.assigneeId, approval.requestedById].filter(
      (value, index, array): value is string =>
        typeof value === 'string' &&
        array.indexOf(value) === index &&
        value !== approval.decidedById,
    );
    for (const userId of recipients) {
      notificationIds.push(
        await notifyUser(tx, {
          organizationId: approval.organizationId,
          userId,
          type: 'APPROVAL_DECIDED',
          title: `${approval.title} was rejected`,
          body: approval.decisionNote ?? 'The proposal was rejected.',
          entityType: 'Approval',
          entityId: approval.id,
        }),
      );
    }
  });

  await Promise.allSettled([
    publishRealtime(approval.organizationId, 'ticket.updated', {
      ticketId: approval.ticket.id,
      number: approval.ticket.number,
      reason: 'approval_rejected',
      status: 'IN_PROGRESS',
    }),
    publishRealtime(approval.organizationId, 'message.created', {
      ticketId: approval.ticket.id,
      messageId,
      visibility: 'INTERNAL',
    }),
    ...(approval.run
      ? [
          publishRealtime(approval.organizationId, 'ai.run.completed', {
            runId: approval.run.id,
            ticketId: approval.ticket.id,
            status: 'COMPLETED',
            step: 'approval_rejected',
          }),
        ]
      : []),
    ...notificationIds.map((id) => publishNotification(id)),
  ]);

  return { status: 'REJECTED' };
}

export async function processApprovalDecision(approvalId: string): Promise<ApprovalProcessResult> {
  const approval = await prisma.approval.findUnique({
    where: { id: approvalId },
    select: { status: true },
  });
  if (!approval) return { skipped: true, reason: 'not_found' };
  if (approval.status === 'APPROVED') return processApproved(approvalId);
  if (approval.status === 'REJECTED') return processRejected(approvalId);
  return { skipped: true, reason: `status_${approval.status}` };
}
