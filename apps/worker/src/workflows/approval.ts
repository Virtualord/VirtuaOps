import { prisma, type Approval, type Prisma } from '@virtuaops/database';
import { formatCurrency } from '@virtuaops/shared';
import { logger } from '../logger';
import { publishRealtime } from '../realtime';
import { runInvestigation } from './investigation';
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
    typeof action.amount === 'string'
      ? formatCurrency(action.amount, typeof action.currency === 'string' ? action.currency : 'INR')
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
        // Keep the run paused at its LangGraph interrupt. The graph resume
        // after this transaction is what completes the run, so a crash here
        // can be recovered by resuming from the persisted checkpoint.
        await tx.aIRun.updateMany({
          where: { id: approval.run.id, status: 'WAITING_FOR_APPROVAL' },
          data: {
            currentStep: 'approval_executed',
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
      ...notificationIds.map((id) => publishNotification(id)),
    ]);

    // Resume the paused LangGraph thread now that the database approval is
    // EXECUTED. Failures here must not fail the (already committed) approval
    // execution: startup recovery and duplicate decision jobs resume again.
    if (approval.run) {
      try {
        await runInvestigation(approval.run.id);
      } catch (error) {
        logger.warn(
          { err: error, approvalId, runId: approval.run.id },
          'approval executed but graph resume failed; recovery will retry',
        );
      }
    }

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

  // Claim this rejection processing attempt by optimistic version so a
  // duplicate job cannot create a second rejection message. If a previous
  // attempt already committed its transaction (crash before graph resume),
  // only the idempotent resume runs again.
  const claimed = await prisma.approval.updateMany({
    where: { id: approval.id, status: 'REJECTED', version: approval.version },
    data: { version: { increment: 1 } },
  });
  if (claimed.count !== 1) return { skipped: true, reason: 'already_claimed' };

  const priorOutput = (approval.run?.output ?? {}) as Record<string, unknown>;
  if (approval.run && priorOutput.outcome === 'approval_rejected') {
    try {
      await runInvestigation(approval.run.id);
    } catch (error) {
      logger.warn(
        { err: error, approvalId, runId: approval.run.id },
        'duplicate rejection resume failed; recovery will retry',
      );
    }
    return { status: 'REJECTED' };
  }

  const notificationIds: string[] = [];
  let messageId: string | undefined;

  await prisma.$transaction(async (tx) => {
    if (approval.run) {
      // Keep the run paused; the graph resume below completes it from its
      // persisted checkpoint, exactly as for executed approvals.
      await tx.aIRun.updateMany({
        where: { id: approval.run.id, status: 'WAITING_FOR_APPROVAL' },
        data: {
          currentStep: 'approval_rejected',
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
    ...notificationIds.map((id) => publishNotification(id)),
  ]);

  if (approval.run) {
    try {
      await runInvestigation(approval.run.id);
    } catch (error) {
      logger.warn(
        { err: error, approvalId, runId: approval.run.id },
        'approval rejected but graph resume failed; recovery will retry',
      );
    }
  }

  return { status: 'REJECTED' };
}

export async function processApprovalDecision(approvalId: string): Promise<ApprovalProcessResult> {
  const approval = await prisma.approval.findUnique({
    where: { id: approvalId },
    select: { status: true, runId: true },
  });
  if (!approval) return { skipped: true, reason: 'not_found' };
  if (approval.status === 'APPROVED') return processApproved(approvalId);
  if (approval.status === 'REJECTED') return processRejected(approvalId);
  if (approval.status === 'EXECUTED' && approval.runId) {
    // Duplicate delivery after a crash between execution and graph resume:
    // resume the paused thread again. The resume claim and LangGraph's
    // completed-thread check make this idempotent.
    const run = await prisma.aIRun.findUnique({
      where: { id: approval.runId },
      select: { status: true },
    });
    if (run && run.status === 'COMPLETED') {
      return { skipped: true, reason: 'already_resumed' };
    }
    const resumed = await runInvestigation(approval.runId);
    return resumed.approvalId ? { status: 'EXECUTED' } : { skipped: true, reason: resumed.reason };
  }
  return { skipped: true, reason: `status_${approval.status}` };
}
