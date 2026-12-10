import { Router, type Request } from 'express';
import { z } from 'zod';
import { prisma, type Prisma } from '@virtuaops/database';
import { ERROR_CODES } from '@virtuaops/shared';
import {
  aiRunListQuerySchema,
  approvalListQuerySchema,
  approveSchema,
  rejectSchema,
} from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, forbidden, notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';
import { enqueueOutbox } from '../../lib/outbox';
import { notify } from '../../lib/notifications';
import { emitOrganizationEvent } from '../../realtime';
import { currentTraceparent } from '@virtuaops/observability';

export const approvalsRouter = Router({ mergeParams: true });

const approvalParams = z.object({
  organizationId: z.string(),
  approvalId: z.string().min(1).max(64),
});
const runParams = z.object({
  organizationId: z.string(),
  runId: z.string().min(1).max(64),
});

const approvalInclude = {
  ticket: {
    select: {
      id: true,
      number: true,
      subject: true,
      status: true,
      priority: true,
      customer: { select: { id: true, name: true, email: true, status: true } },
    },
  },
  requestedBy: { select: { id: true, name: true, email: true } },
  decidedBy: { select: { id: true, name: true, email: true } },
  run: {
    select: {
      id: true,
      status: true,
      currentStep: true,
      model: true,
      startedAt: true,
      completedAt: true,
      error: true,
    },
  },
} satisfies Prisma.ApprovalInclude;

approvalsRouter.get(
  '/',
  requirePermission('approvals:read'),
  validate({ query: approvalListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof approvalListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where: Prisma.ApprovalWhereInput = {
      organizationId: tenant.organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.ticketId ? { ticketId: query.ticketId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [approvals, total] = await prisma.$transaction([
      prisma.approval.findMany({
        where,
        include: approvalInclude,
        orderBy:
          query.sort === 'decidedAt' ? { decidedAt: query.order } : { requestedAt: query.order },
        skip,
        take,
      }),
      prisma.approval.count({ where }),
    ]);
    sendList(res, approvals, paginationMeta(total, page, pageSize));
  }),
);

approvalsRouter.get(
  '/:approvalId',
  requirePermission('approvals:read'),
  validate({ params: approvalParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { approvalId } = getValidated<{ approvalId: string }>(req, 'params');
    const approval = await prisma.approval.findFirst({
      where: { id: approvalId, organizationId: tenant.organizationId },
      include: {
        ...approvalInclude,
        ticket: {
          select: {
            id: true,
            number: true,
            subject: true,
            description: true,
            status: true,
            priority: true,
            customer: true,
            order: { include: { items: true, shipments: true } },
            messages: {
              select: {
                id: true,
                authorType: true,
                visibility: true,
                body: true,
                createdAt: true,
                author: { select: { id: true, name: true } },
              },
              orderBy: { createdAt: 'asc' },
              take: 100,
            },
          },
        },
        run: {
          select: {
            id: true,
            status: true,
            currentStep: true,
            model: true,
            startedAt: true,
            completedAt: true,
            error: true,
            classification: true,
            retrieval: true,
            investigation: true,
            proposal: true,
            output: true,
            toolExecutions: {
              select: {
                id: true,
                toolName: true,
                arguments: true,
                result: true,
                status: true,
                error: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });
    if (!approval) throw notFound('Approval');
    sendData(res, approval);
  }),
);

async function decideApproval(
  mode: 'approve' | 'reject',
  approvalId: string,
  note: string | undefined,
  req: Request,
) {
  const tenant = req.tenant!;
  const approval = await prisma.approval.findFirst({
    where: { id: approvalId, organizationId: tenant.organizationId },
    select: {
      id: true,
      status: true,
      version: true,
      type: true,
      title: true,
      ticketId: true,
      runId: true,
      requestedById: true,
      expiresAt: true,
      ticket: { select: { number: true, assigneeId: true } },
    },
  });
  if (!approval) throw notFound('Approval');
  if (approval.status !== 'PENDING') {
    throw conflict('This approval has already been decided', ERROR_CODES.APPROVAL_ALREADY_DECIDED);
  }
  if (approval.expiresAt && approval.expiresAt.getTime() <= Date.now()) {
    throw conflict('This approval has expired', ERROR_CODES.APPROVAL_ALREADY_DECIDED);
  }
  if (approval.requestedById === tenant.userId) {
    throw conflict(
      'You cannot decide an approval you requested',
      ERROR_CODES.APPROVAL_SELF_DECISION,
    );
  }

  const nextStatus = mode === 'approve' ? 'APPROVED' : 'REJECTED';

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.approval.updateMany({
      where: {
        id: approval.id,
        organizationId: tenant.organizationId,
        status: 'PENDING',
        version: approval.version,
      },
      data: {
        status: nextStatus,
        decidedById: tenant.userId,
        decidedAt: new Date(),
        decisionNote: note ?? null,
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) {
      throw conflict(
        'This approval has already been decided',
        ERROR_CODES.APPROVAL_ALREADY_DECIDED,
      );
    }

    const fresh = await tx.approval.findUniqueOrThrow({
      where: { id: approval.id },
      include: approvalInclude,
    });

    await writeAudit(tx, {
      organizationId: tenant.organizationId,
      actorUserId: tenant.userId,
      action: mode === 'approve' ? 'approval.approved' : 'approval.rejected',
      entityType: 'Approval',
      entityId: approval.id,
      metadata: {
        ticketId: approval.ticketId,
        ticketNumber: approval.ticket.number,
        type: approval.type,
        note: note ?? null,
      },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    await enqueueOutbox(tx, {
      organizationId: tenant.organizationId,
      type: mode === 'approve' ? 'approval.approved' : 'approval.rejected',
      aggregateType: 'Approval',
      aggregateId: approval.id,
      payload: {
        approvalId: approval.id,
        runId: approval.runId,
        ticketId: approval.ticketId,
        decision: nextStatus,
        traceparent: currentTraceparent(),
      },
    });

    if (approval.ticket.assigneeId && approval.ticket.assigneeId !== tenant.userId) {
      await notify(tx, {
        organizationId: tenant.organizationId,
        userId: approval.ticket.assigneeId,
        type: 'APPROVAL_DECIDED',
        title: `${approval.title} was ${nextStatus.toLowerCase()}`,
        body: note ?? `Ticket #${approval.ticket.number}`,
        entityType: 'Approval',
        entityId: approval.id,
      });
    }

    return fresh;
  });

  await emitOrganizationEvent(
    tenant.organizationId,
    mode === 'approve' ? 'approval.approved' : 'approval.rejected',
    {
      approvalId: updated.id,
      ticketId: updated.ticketId,
      type: updated.type,
      title: updated.title,
    },
  );
  return updated;
}

approvalsRouter.post(
  '/:approvalId/approve',
  requirePermission('approvals:decide'),
  validate({ params: approvalParams, body: approveSchema }),
  asyncHandler(async (req, res) => {
    const { approvalId } = getValidated<{ approvalId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof approveSchema>>(req, 'body');
    if (!req.tenant) throw forbidden();
    const approval = await decideApproval('approve', approvalId, input.note, req);
    sendData(res, approval);
  }),
);

approvalsRouter.post(
  '/:approvalId/reject',
  requirePermission('approvals:decide'),
  validate({ params: approvalParams, body: rejectSchema }),
  asyncHandler(async (req, res) => {
    const { approvalId } = getValidated<{ approvalId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof rejectSchema>>(req, 'body');
    if (!req.tenant) throw forbidden();
    const approval = await decideApproval('reject', approvalId, input.note, req);
    sendData(res, approval);
  }),
);

export const aiRunsRouter = Router({ mergeParams: true });

aiRunsRouter.get(
  '/',
  requirePermission('ai:read'),
  validate({ query: aiRunListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof aiRunListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where: Prisma.AIRunWhereInput = {
      organizationId: tenant.organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.ticketId ? { ticketId: query.ticketId } : {}),
      ...(query.search
        ? {
            OR: [
              { ticket: { number: Number.parseInt(query.search, 10) || -1 } },
              { ticket: { subject: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [runs, total] = await prisma.$transaction([
      prisma.aIRun.findMany({
        where,
        select: {
          id: true,
          status: true,
          currentStep: true,
          model: true,
          workflowType: true,
          startedAt: true,
          completedAt: true,
          createdAt: true,
          error: true,
          ticket: {
            select: {
              id: true,
              number: true,
              subject: true,
              status: true,
              priority: true,
              customer: { select: { id: true, name: true } },
            },
          },
          approvals: { select: { id: true, status: true, type: true, title: true } },
          _count: { select: { toolExecutions: true, checkpoints: true } },
        },
        orderBy: { createdAt: query.order },
        skip,
        take,
      }),
      prisma.aIRun.count({ where }),
    ]);
    sendList(res, runs, paginationMeta(total, page, pageSize));
  }),
);

aiRunsRouter.get(
  '/:runId',
  requirePermission('ai:read'),
  validate({ params: runParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { runId } = getValidated<{ runId: string }>(req, 'params');
    const run = await prisma.aIRun.findFirst({
      where: { id: runId, organizationId: tenant.organizationId },
      select: {
        id: true,
        status: true,
        currentStep: true,
        model: true,
        workflowType: true,
        startedAt: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
        error: true,
        classification: true,
        retrieval: true,
        investigation: true,
        proposal: true,
        output: true,
        ticket: {
          select: {
            id: true,
            number: true,
            subject: true,
            status: true,
            priority: true,
            customer: { select: { id: true, name: true, email: true } },
          },
        },
        approvals: {
          select: {
            id: true,
            status: true,
            type: true,
            title: true,
            risk: true,
            proposedAction: true,
            evidence: true,
            requestedAt: true,
            decidedAt: true,
            decidedBy: { select: { id: true, name: true } },
          },
        },
        toolExecutions: {
          select: {
            id: true,
            toolName: true,
            arguments: true,
            result: true,
            status: true,
            error: true,
            startedAt: true,
            completedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        checkpoints: {
          select: { id: true, step: true, createdAt: true, state: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!run) throw notFound('AI run');
    sendData(res, run);
  }),
);
