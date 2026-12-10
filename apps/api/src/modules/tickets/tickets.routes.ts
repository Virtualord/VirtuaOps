import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Prisma } from '@virtuaops/database';
import {
  ERROR_CODES,
  canTransitionTicket,
  isTerminalTicketStatus,
  type TicketStatus,
} from '@virtuaops/shared';
import {
  assignTicketSchema,
  changeTicketStatusSchema,
  createMessageSchema,
  createTicketSchema,
  investigateTicketSchema,
  ticketListQuerySchema,
  updateTicketSchema,
} from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendCreated, sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';
import { enqueueOutbox } from '../../lib/outbox';
import { notify } from '../../lib/notifications';
import { emitOrganizationEvent } from '../../realtime';
import { currentTraceparent } from '@virtuaops/observability';

export const ticketsRouter = Router({ mergeParams: true });

const ticketParams = z.object({
  organizationId: z.string(),
  ticketId: z.string().min(1).max(64),
});

const SLA_HOURS: Record<string, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 48,
};

function ticketWhere(
  organizationId: string,
  query: z.infer<typeof ticketListQuerySchema>,
): Prisma.TicketWhereInput {
  const conditions: Prisma.TicketWhereInput[] = [];
  if (query.search) {
    const numeric = /^\d+$/.test(query.search) ? Number(query.search) : null;
    conditions.push({
      OR: [
        { subject: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { customer: { name: { contains: query.search, mode: 'insensitive' } } },
        { customer: { email: { contains: query.search, mode: 'insensitive' } } },
        { order: { orderNumber: { contains: query.search, mode: 'insensitive' } } },
        ...(numeric !== null ? [{ number: numeric }] : []),
      ],
    });
  }

  return {
    organizationId,
    deletedAt: null,
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.customerId ? { customerId: query.customerId } : {}),
    ...(query.orderId ? { orderId: query.orderId } : {}),
    ...(query.assigneeId === 'unassigned'
      ? { assigneeId: null }
      : query.assigneeId && query.assigneeId !== 'me'
        ? { assigneeId: query.assigneeId }
        : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
    ...(conditions.length > 0 ? { AND: conditions } : {}),
  };
}

ticketsRouter.get(
  '/',
  requirePermission('tickets:read'),
  validate({ query: ticketListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof ticketListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);

    const where = ticketWhere(tenant.organizationId, query);
    if (query.assigneeId === 'me') where.assigneeId = tenant.userId;

    const [tickets, total] = await prisma.$transaction([
      prisma.ticket.findMany({
        where,
        include: ticketListInclude,
        orderBy:
          query.sort === 'createdAt' ? { createdAt: query.order } : { updatedAt: query.order },
        skip,
        take,
      }),
      prisma.ticket.count({ where }),
    ]);
    sendList(res, tickets, paginationMeta(total, page, pageSize));
  }),
);

const ticketListInclude = {
  customer: { select: { id: true, name: true, email: true, status: true, company: true } },
  assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
  order: { select: { id: true, orderNumber: true, status: true } },
  _count: { select: { messages: true, approvals: { where: { status: 'PENDING' } } } },
  aiRuns: {
    select: { id: true, status: true, currentStep: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.TicketInclude;

ticketsRouter.post(
  '/',
  requirePermission('tickets:write'),
  validate({ body: createTicketSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof createTicketSchema>>(req, 'body');

    const organization = await prisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: { id: true, settings: true },
    });
    if (!organization) throw notFound('Organization');
    const settings = (organization.settings ?? {}) as Record<string, unknown>;
    const aiEnabled = settings.aiInvestigationEnabled !== false;

    const result = await prisma.$transaction(async (tx) => {
      let customerId = input.customerId;
      if (customerId) {
        const customer = await tx.customer.findFirst({
          where: {
            id: customerId,
            organizationId: tenant.organizationId,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!customer) throw notFound('Customer');
      } else if (input.customer) {
        const duplicate = await tx.customer.findFirst({
          where: {
            organizationId: tenant.organizationId,
            email: input.customer.email,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (duplicate) throw conflict('A customer with that email already exists');
        const customer = await tx.customer.create({
          data: {
            organizationId: tenant.organizationId,
            name: input.customer.name,
            email: input.customer.email,
            phone: input.customer.phone,
            company: input.customer.company,
          },
          select: { id: true },
        });
        customerId = customer.id;
      }
      if (!customerId) throw notFound('Customer');

      if (input.orderId) {
        const order = await tx.order.findFirst({
          where: {
            id: input.orderId,
            organizationId: tenant.organizationId,
            customerId,
          },
          select: { id: true },
        });
        if (!order) throw notFound('Order');
      }

      if (input.assigneeId) {
        const assignee = await tx.membership.findFirst({
          where: {
            organizationId: tenant.organizationId,
            userId: input.assigneeId,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        if (!assignee) throw notFound('Assignee');
      }

      const sequence = await tx.organization.update({
        where: { id: tenant.organizationId },
        data: { ticketSequence: { increment: 1 } },
        select: { ticketSequence: true },
      });

      const now = new Date();
      const ticket = await tx.ticket.create({
        data: {
          organizationId: tenant.organizationId,
          number: sequence.ticketSequence,
          customerId,
          orderId: input.orderId ?? null,
          assigneeId: input.assigneeId ?? null,
          createdById: tenant.userId,
          subject: input.subject,
          description: input.description,
          priority: input.priority,
          category: input.category,
          channel: input.channel,
          status: 'OPEN',
          slaDueAt: new Date(now.getTime() + (SLA_HOURS[input.priority] ?? 24) * 60 * 60 * 1_000),
          messages: {
            create: {
              organizationId: tenant.organizationId,
              authorType: 'CUSTOMER',
              visibility: 'PUBLIC',
              body: input.description,
              metadata: { channel: input.channel, source: 'ticket_create' },
            },
          },
        },
        include: {
          customer: true,
          assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'ticket.created',
        entityType: 'Ticket',
        entityId: ticket.id,
        metadata: {
          ticketNumber: ticket.number,
          customerId,
          priority: ticket.priority,
          category: ticket.category,
          channel: ticket.channel,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'ticket.created',
        aggregateType: 'Ticket',
        aggregateId: ticket.id,
        payload: {
          ticketId: ticket.id,
          number: ticket.number,
          subject: ticket.subject,
          priority: ticket.priority,
        },
      });

      if (input.assigneeId && input.assigneeId !== tenant.userId) {
        await notify(tx, {
          organizationId: tenant.organizationId,
          userId: input.assigneeId,
          type: 'TICKET_ASSIGNED',
          title: `Ticket #${ticket.number} assigned to you`,
          body: ticket.subject,
          entityType: 'Ticket',
          entityId: ticket.id,
        });
      }

      let aiRunId: string | null = null;
      if (aiEnabled) {
        const run = await tx.aIRun.create({
          data: {
            organizationId: tenant.organizationId,
            ticketId: ticket.id,
            status: 'QUEUED',
            threadId: `ai-run:${randomUUID()}`,
            input: { ticketId: ticket.id, trigger: 'ticket.created' },
          },
          select: { id: true },
        });
        aiRunId = run.id;
        await enqueueOutbox(tx, {
          organizationId: tenant.organizationId,
          type: 'ai.investigation.requested',
          aggregateType: 'AIRun',
          aggregateId: run.id,
          payload: {
            runId: run.id,
            ticketId: ticket.id,
            trigger: 'ticket.created',
            traceparent: currentTraceparent(),
          },
        });
      }

      return { ticket, aiRunId };
    });

    await Promise.all([
      emitOrganizationEvent(tenant.organizationId, 'ticket.created', {
        ticketId: result.ticket.id,
        number: result.ticket.number,
        subject: result.ticket.subject,
        priority: result.ticket.priority,
      }),
      result.aiRunId
        ? emitOrganizationEvent(tenant.organizationId, 'ai.run.progress', {
            runId: result.aiRunId,
            ticketId: result.ticket.id,
            status: 'QUEUED',
            step: 'queued',
          })
        : Promise.resolve(),
    ]);

    sendCreated(res, { ...result.ticket, aiRunId: result.aiRunId });
  }),
);

ticketsRouter.get(
  '/:ticketId',
  requirePermission('tickets:read'),
  validate({ params: ticketParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      include: {
        customer: true,
        assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
        createdBy: { select: { id: true, name: true } },
        order: {
          include: {
            items: true,
            shipments: { orderBy: { createdAt: 'desc' } },
          },
        },
        messages: {
          include: { author: { select: { id: true, name: true, avatarUrl: true } } },
          orderBy: { createdAt: 'asc' },
          take: 300,
        },
        approvals: {
          orderBy: { requestedAt: 'desc' },
          include: {
            decidedBy: { select: { id: true, name: true } },
          },
        },
        aiRuns: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: {
            toolExecutions: { orderBy: { createdAt: 'asc' } },
            approvals: { select: { id: true, status: true, type: true } },
          },
        },
        _count: { select: { messages: true } },
      },
    });
    if (!ticket) throw notFound('Ticket');
    sendData(res, ticket);
  }),
);

ticketsRouter.patch(
  '/:ticketId',
  requirePermission('tickets:write'),
  validate({ params: ticketParams, body: updateTicketSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof updateTicketSchema>>(req, 'body');

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: { id: true, version: true, orderId: true, customerId: true },
    });
    if (!ticket) throw notFound('Ticket');

    if (input.orderId) {
      const order = await prisma.order.findFirst({
        where: {
          id: input.orderId,
          organizationId: tenant.organizationId,
          customerId: ticket.customerId,
        },
        select: { id: true },
      });
      if (!order) throw notFound('Order');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.ticket.updateMany({
        where: {
          id: ticket.id,
          organizationId: tenant.organizationId,
          version: input.version,
        },
        data: {
          ...(input.subject ? { subject: input.subject } : {}),
          ...(input.priority ? { priority: input.priority } : {}),
          ...(input.category ? { category: input.category } : {}),
          ...(input.orderId !== undefined ? { orderId: input.orderId } : {}),
          version: { increment: 1 },
        },
      });
      if (result.count !== 1) {
        throw conflict(
          'This ticket changed since you loaded it. Refresh and try again.',
          ERROR_CODES.VERSION_CONFLICT,
        );
      }

      const fresh = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'ticket.updated',
        entityType: 'Ticket',
        entityId: ticket.id,
        metadata: { fields: Object.keys(input).filter((key) => key !== 'version') },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'ticket.updated',
        aggregateType: 'Ticket',
        aggregateId: ticket.id,
        payload: { ticketId: ticket.id, number: fresh.number },
      });
      return fresh;
    });

    await emitOrganizationEvent(tenant.organizationId, 'ticket.updated', {
      ticketId: updated.id,
      number: updated.number,
      reason: 'fields_updated',
    });
    sendData(res, updated);
  }),
);

ticketsRouter.post(
  '/:ticketId/assign',
  requirePermission('tickets:assign'),
  validate({ params: ticketParams, body: assignTicketSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof assignTicketSchema>>(req, 'body');

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: { id: true, number: true, version: true },
    });
    if (!ticket) throw notFound('Ticket');

    if (input.assigneeId) {
      const member = await prisma.membership.findFirst({
        where: {
          organizationId: tenant.organizationId,
          userId: input.assigneeId,
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      if (!member) throw notFound('Assignee');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.ticket.updateMany({
        where: {
          id: ticket.id,
          organizationId: tenant.organizationId,
          version: input.version,
        },
        data: { assigneeId: input.assigneeId, version: { increment: 1 } },
      });
      if (result.count !== 1) {
        throw conflict(
          'This ticket changed since you loaded it. Refresh and try again.',
          ERROR_CODES.VERSION_CONFLICT,
        );
      }

      const fresh = await tx.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        include: { assignee: { select: { id: true, name: true, email: true } } },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: input.assigneeId ? 'ticket.assigned' : 'ticket.unassigned',
        entityType: 'Ticket',
        entityId: ticket.id,
        metadata: { assigneeId: input.assigneeId },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'ticket.assigned',
        aggregateType: 'Ticket',
        aggregateId: ticket.id,
        payload: { ticketId: ticket.id, assigneeId: input.assigneeId },
      });
      if (input.assigneeId && input.assigneeId !== tenant.userId) {
        await notify(tx, {
          organizationId: tenant.organizationId,
          userId: input.assigneeId,
          type: 'TICKET_ASSIGNED',
          title: `Ticket #${ticket.number} assigned to you`,
          body: fresh.subject,
          entityType: 'Ticket',
          entityId: ticket.id,
        });
      }
      return fresh;
    });

    await emitOrganizationEvent(tenant.organizationId, 'ticket.assigned', {
      ticketId: updated.id,
      assigneeId: input.assigneeId,
      number: updated.number,
    });
    sendData(res, updated);
  }),
);

ticketsRouter.post(
  '/:ticketId/status',
  requirePermission('tickets:write'),
  validate({ params: ticketParams, body: changeTicketStatusSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof changeTicketStatusSchema>>(req, 'body');

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: {
        id: true,
        number: true,
        status: true,
        version: true,
        assigneeId: true,
      },
    });
    if (!ticket) throw notFound('Ticket');
    if (!canTransitionTicket(ticket.status as TicketStatus, input.status)) {
      throw conflict(
        `A ticket cannot move from ${ticket.status.toLowerCase()} to ${input.status.toLowerCase()}`,
        ERROR_CODES.TICKET_TRANSITION_INVALID,
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.ticket.updateMany({
        where: {
          id: ticket.id,
          organizationId: tenant.organizationId,
          version: input.version,
        },
        data: {
          status: input.status,
          version: { increment: 1 },
          ...(input.status === 'RESOLVED' ? { resolvedAt: now } : {}),
          ...(input.status === 'CLOSED' ? { closedAt: now } : {}),
          ...(input.status === 'OPEN' || input.status === 'IN_PROGRESS'
            ? { resolvedAt: null, closedAt: null }
            : {}),
        },
      });
      if (result.count !== 1) {
        throw conflict(
          'This ticket changed since you loaded it. Refresh and try again.',
          ERROR_CODES.VERSION_CONFLICT,
        );
      }

      const fresh = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
      if (input.note) {
        await tx.message.create({
          data: {
            organizationId: tenant.organizationId,
            ticketId: ticket.id,
            authorUserId: tenant.userId,
            authorType: 'USER',
            visibility: 'INTERNAL',
            body: input.note,
            metadata: { event: 'status_change', status: input.status },
          },
        });
      }

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'ticket.status_changed',
        entityType: 'Ticket',
        entityId: ticket.id,
        metadata: { from: ticket.status, to: input.status, note: input.note ?? null },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'ticket.updated',
        aggregateType: 'Ticket',
        aggregateId: ticket.id,
        payload: { ticketId: ticket.id, status: input.status, number: ticket.number },
      });
      return fresh;
    });

    await emitOrganizationEvent(tenant.organizationId, 'ticket.updated', {
      ticketId: updated.id,
      number: updated.number,
      status: updated.status,
    });
    sendData(res, updated);
  }),
);

ticketsRouter.get(
  '/:ticketId/messages',
  requirePermission('tickets:read'),
  validate({ params: ticketParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!ticket) throw notFound('Ticket');

    const messages = await prisma.message.findMany({
      where: { ticketId: ticket.id, organizationId: tenant.organizationId },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
      orderBy: { createdAt: 'asc' },
      take: 300,
    });
    sendData(res, messages);
  }),
);

ticketsRouter.post(
  '/:ticketId/messages',
  requirePermission('messages:write'),
  validate({ params: ticketParams, body: createMessageSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof createMessageSchema>>(req, 'body');

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: {
        id: true,
        number: true,
        status: true,
        firstResponseAt: true,
        assigneeId: true,
      },
    });
    if (!ticket) throw notFound('Ticket');
    if (ticket.status === 'CLOSED') {
      throw conflict('Reopen this ticket before replying', ERROR_CODES.TICKET_TRANSITION_INVALID);
    }

    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          organizationId: tenant.organizationId,
          ticketId: ticket.id,
          authorUserId: tenant.userId,
          authorType: 'USER',
          visibility: input.visibility,
          body: input.body,
        },
        include: { author: { select: { id: true, name: true, avatarUrl: true } } },
      });

      const update: Prisma.TicketUpdateInput = { updatedAt: new Date() };
      if (input.visibility === 'PUBLIC' && !ticket.firstResponseAt) {
        update.firstResponseAt = new Date();
      }
      if (ticket.status === 'OPEN' && input.visibility === 'PUBLIC') {
        update.status = 'IN_PROGRESS';
      }
      await tx.ticket.update({ where: { id: ticket.id }, data: update });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'message.created',
        entityType: 'Message',
        entityId: created.id,
        metadata: {
          ticketId: ticket.id,
          visibility: input.visibility,
          length: input.body.length,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'message.created',
        aggregateType: 'Message',
        aggregateId: created.id,
        payload: {
          messageId: created.id,
          ticketId: ticket.id,
          visibility: input.visibility,
        },
      });
      return created;
    });

    await emitOrganizationEvent(tenant.organizationId, 'message.created', {
      ticketId: ticket.id,
      messageId: message.id,
      visibility: message.visibility,
    });
    sendCreated(res, message);
  }),
);

ticketsRouter.post(
  '/:ticketId/investigate',
  requirePermission('ai:run'),
  validate({ params: ticketParams, body: investigateTicketSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { ticketId } = getValidated<{ ticketId: string }>(req, 'params');
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId: tenant.organizationId, deletedAt: null },
      select: { id: true, number: true, status: true },
    });
    if (!ticket) throw notFound('Ticket');
    if (isTerminalTicketStatus(ticket.status as TicketStatus)) {
      throw conflict(
        'Reopen this ticket before running a new investigation',
        ERROR_CODES.TICKET_TRANSITION_INVALID,
      );
    }

    const run = await prisma.$transaction(async (tx) => {
      const active = await tx.aIRun.findFirst({
        where: {
          ticketId: ticket.id,
          organizationId: tenant.organizationId,
          status: { in: ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'] },
        },
        select: { id: true, status: true },
      });
      if (active) {
        throw conflict(
          'An AI investigation is already active for this ticket',
          ERROR_CODES.AI_RUN_ACTIVE,
          { runId: active.id, status: active.status },
        );
      }

      const created = await tx.aIRun.create({
        data: {
          organizationId: tenant.organizationId,
          ticketId: ticket.id,
          status: 'QUEUED',
          threadId: `ai-run:${randomUUID()}`,
          input: { ticketId: ticket.id, trigger: 'manual', requestedBy: tenant.userId },
        },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'ai.run.requested',
        entityType: 'AIRun',
        entityId: created.id,
        metadata: { ticketId: ticket.id, ticketNumber: ticket.number, trigger: 'manual' },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'ai.investigation.requested',
        aggregateType: 'AIRun',
        aggregateId: created.id,
        payload: {
          runId: created.id,
          ticketId: ticket.id,
          trigger: 'manual',
          traceparent: currentTraceparent(),
        },
      });
      return created;
    });

    await emitOrganizationEvent(tenant.organizationId, 'ai.run.progress', {
      runId: run.id,
      ticketId: ticket.id,
      status: 'QUEUED',
      step: 'queued',
    });
    sendCreated(res, run);
  }),
);
