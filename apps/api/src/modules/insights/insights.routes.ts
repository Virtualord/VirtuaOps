import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Prisma } from '@virtuaops/database';
import {
  addMoney,
  dateKeyInTimeZone,
  DEFAULT_TIME_ZONE,
  isValidMoney,
  normalizeMoney,
} from '@virtuaops/shared';
import { analyticsQuerySchema, auditListQuerySchema } from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';
import { sanitizeIntegrationConfig } from '../../lib/sanitize';

export const analyticsRouter = Router({ mergeParams: true });

function dayKey(date: Date): string {
  return dateKeyInTimeZone(date, DEFAULT_TIME_ZONE);
}

function daysBetween(days: number): Date {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start;
}

function moneyValue(value: unknown): string {
  if (typeof value === 'string' && isValidMoney(value)) return normalizeMoney(value);
  if (typeof value === 'number' && isValidMoney(value)) return normalizeMoney(value);
  return '0.00';
}

analyticsRouter.get(
  '/overview',
  requirePermission('analytics:read'),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const organizationId = tenant.organizationId;
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1_000);

    const [
      ticketGroups,
      overdue,
      resolvedLast7d,
      responseSamples,
      resolutionSamples,
      aiGroups,
      approvalGroups,
      customerGroups,
      pendingApprovals,
      toolGroups,
      recentTickets,
      slaRisk,
      categoryGroups,
      priorityGroups,
    ] = await Promise.all([
      prisma.ticket.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.ticket.count({
        where: {
          organizationId,
          deletedAt: null,
          slaDueAt: { lt: now },
          status: { notIn: ['RESOLVED', 'CLOSED'] },
        },
      }),
      prisma.ticket.count({
        where: {
          organizationId,
          resolvedAt: { gte: sevenDaysAgo },
          status: { in: ['RESOLVED', 'CLOSED'] },
        },
      }),
      prisma.ticket.findMany({
        where: {
          organizationId,
          createdAt: { gte: thirtyDaysAgo },
          firstResponseAt: { not: null },
        },
        select: { createdAt: true, firstResponseAt: true },
        take: 1_000,
      }),
      prisma.ticket.findMany({
        where: {
          organizationId,
          createdAt: { gte: thirtyDaysAgo },
          resolvedAt: { not: null },
        },
        select: { createdAt: true, resolvedAt: true },
        take: 1_000,
      }),
      prisma.aIRun.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { _all: true },
      }),
      prisma.approval.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { _all: true },
      }),
      prisma.customer.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.approval.findMany({
        where: { organizationId, status: 'PENDING' },
        select: { type: true, proposedAction: true, risk: true },
      }),
      prisma.toolExecution.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { _all: true },
      }),
      prisma.ticket.findMany({
        where: { organizationId, deletedAt: null },
        select: {
          id: true,
          number: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
          customer: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.ticket.findMany({
        where: {
          organizationId,
          deletedAt: null,
          slaDueAt: { not: null },
          status: { notIn: ['RESOLVED', 'CLOSED'] },
        },
        select: {
          id: true,
          number: true,
          subject: true,
          status: true,
          priority: true,
          slaDueAt: true,
          customer: { select: { id: true, name: true } },
        },
        orderBy: { slaDueAt: 'asc' },
        take: 5,
      }),
      prisma.ticket.groupBy({
        by: ['category'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.ticket.groupBy({
        by: ['priority'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const ticketCount = (status: string) =>
      ticketGroups.find((group) => group.status === status)?._count._all ?? 0;
    const totalTickets = ticketGroups.reduce((total, group) => total + group._count._all, 0);
    const openTickets =
      ticketCount('OPEN') + ticketCount('IN_PROGRESS') + ticketCount('WAITING_FOR_CUSTOMER');

    const aiCount = (status: string) =>
      aiGroups.find((group) => group.status === status)?._count._all ?? 0;
    const totalRuns = aiGroups.reduce((total, group) => total + group._count._all, 0);
    const approvalCount = (status: string) =>
      approvalGroups.find((group) => group.status === status)?._count._all ?? 0;
    const decided =
      approvalCount('APPROVED') + approvalCount('REJECTED') + approvalCount('EXECUTED');
    const accepted = approvalCount('APPROVED') + approvalCount('EXECUTED');

    const averageFirstResponseMinutes =
      responseSamples.length === 0
        ? null
        : Math.round(
            responseSamples.reduce(
              (total, sample) =>
                total +
                ((sample.firstResponseAt?.getTime() ?? 0) - sample.createdAt.getTime()) / 60_000,
              0,
            ) / responseSamples.length,
          );
    const averageResolutionHours =
      resolutionSamples.length === 0
        ? null
        : Number(
            (
              resolutionSamples.reduce(
                (total, sample) =>
                  total +
                  ((sample.resolvedAt?.getTime() ?? 0) - sample.createdAt.getTime()) /
                    (60 * 60 * 1_000),
                0,
              ) / resolutionSamples.length
            ).toFixed(1),
          );

    const pendingValue = addMoney(
      ...pendingApprovals.map((approval) => {
        const action = (approval.proposedAction ?? {}) as Record<string, unknown>;
        return moneyValue(action.amount ?? action.costToBusiness);
      }),
    );

    const executedTools = toolGroups
      .filter((group) => group.status === 'EXECUTED')
      .reduce((total, group) => total + group._count._all, 0);
    const failedTools = toolGroups
      .filter((group) => group.status === 'FAILED' || group.status === 'REJECTED')
      .reduce((total, group) => total + group._count._all, 0);

    sendData(res, {
      generatedAt: now.toISOString(),
      tickets: {
        total: totalTickets,
        open: openTickets,
        urgent:
          (priorityGroups.find((group) => group.priority === 'URGENT')?._count._all ?? 0) > 0
            ? await prisma.ticket.count({
                where: {
                  organizationId,
                  deletedAt: null,
                  priority: 'URGENT',
                  status: { notIn: ['RESOLVED', 'CLOSED'] },
                },
              })
            : 0,
        overdue,
        resolved7d: resolvedLast7d,
        averageFirstResponseMinutes,
        averageResolutionHours,
        byStatus: ticketGroups.map((group) => ({
          status: group.status,
          count: group._count._all,
        })),
        byCategory: categoryGroups.map((group) => ({
          category: group.category,
          count: group._count._all,
        })),
        byPriority: priorityGroups.map((group) => ({
          priority: group.priority,
          count: group._count._all,
        })),
      },
      customers: {
        total: customerGroups.reduce((total, group) => total + group._count._all, 0),
        vip: customerGroups.find((group) => group.status === 'VIP')?._count._all ?? 0,
        atRisk: customerGroups.find((group) => group.status === 'AT_RISK')?._count._all ?? 0,
      },
      ai: {
        totalRuns,
        active: aiCount('QUEUED') + aiCount('RUNNING'),
        waitingForApproval: aiCount('WAITING_FOR_APPROVAL'),
        completed: aiCount('COMPLETED'),
        failed: aiCount('FAILED'),
        acceptanceRate: decided === 0 ? null : Math.round((accepted / decided) * 100),
        toolSuccessRate:
          executedTools + failedTools === 0
            ? null
            : Math.round((executedTools / (executedTools + failedTools)) * 100),
      },
      approvals: {
        pending: approvalCount('PENDING'),
        approved: approvalCount('APPROVED'),
        rejected: approvalCount('REJECTED'),
        executed: approvalCount('EXECUTED'),
        failed: approvalCount('FAILED'),
        pendingValue,
        highRiskPending: pendingApprovals.filter((approval) => approval.risk === 'HIGH').length,
      },
      recentTickets,
      slaRisk,
    });
  }),
);

analyticsRouter.get(
  '/trends',
  requirePermission('analytics:read'),
  validate({ query: analyticsQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { days } = getValidated<z.infer<typeof analyticsQuerySchema>>(req, 'query');
    const since = daysBetween(days);

    const [tickets, aiRuns] = await Promise.all([
      prisma.ticket.findMany({
        where: {
          organizationId: tenant.organizationId,
          OR: [{ createdAt: { gte: since } }, { resolvedAt: { gte: since } }],
        },
        select: { createdAt: true, resolvedAt: true },
        take: 5_000,
      }),
      prisma.aIRun.findMany({
        where: { organizationId: tenant.organizationId, createdAt: { gte: since } },
        select: { createdAt: true, status: true },
        take: 5_000,
      }),
    ]);

    const buckets = new Map<
      string,
      { created: number; resolved: number; aiRuns: number; aiFailures: number }
    >();
    for (let index = 0; index < days; index += 1) {
      const date = new Date(since);
      date.setUTCDate(since.getUTCDate() + index);
      buckets.set(dayKey(date), { created: 0, resolved: 0, aiRuns: 0, aiFailures: 0 });
    }

    for (const ticket of tickets) {
      if (ticket.createdAt >= since) {
        const bucket = buckets.get(dayKey(ticket.createdAt));
        if (bucket) bucket.created += 1;
      }
      if (ticket.resolvedAt && ticket.resolvedAt >= since) {
        const bucket = buckets.get(dayKey(ticket.resolvedAt));
        if (bucket) bucket.resolved += 1;
      }
    }
    for (const run of aiRuns) {
      const bucket = buckets.get(dayKey(run.createdAt));
      if (!bucket) continue;
      bucket.aiRuns += 1;
      if (run.status === 'FAILED') bucket.aiFailures += 1;
    }

    sendData(
      res,
      Array.from(buckets.entries()).map(([date, values]) => ({ date, ...values })),
    );
  }),
);

export const auditRouter = Router({ mergeParams: true });

auditRouter.get(
  '/',
  requirePermission('audit:read'),
  validate({ query: auditListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof auditListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where: Prisma.AuditLogWhereInput = {
      organizationId: tenant.organizationId,
      ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search, mode: 'insensitive' } },
              { entityType: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: query.order },
        skip,
        take,
      }),
      prisma.auditLog.count({ where }),
    ]);
    sendList(res, logs, paginationMeta(total, page, pageSize));
  }),
);

export const notificationsRouter = Router({ mergeParams: true });

const notificationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  unread: z.enum(['true', 'false']).optional(),
});

notificationsRouter.get(
  '/',
  requirePermission('notifications:read'),
  validate({ query: notificationQuery }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof notificationQuery>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where: Prisma.NotificationWhereInput = {
      organizationId: tenant.organizationId,
      userId: tenant.userId,
      ...(query.unread === 'true' ? { readAt: null } : {}),
      ...(query.unread === 'false' ? { readAt: { not: null } } : {}),
    };

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: { organizationId: tenant.organizationId, userId: tenant.userId, readAt: null },
      }),
    ]);

    res.json({
      data: notifications,
      meta: { ...paginationMeta(total, page, pageSize), unreadCount },
    });
  }),
);

notificationsRouter.post(
  '/read-all',
  requirePermission('notifications:read'),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const result = await prisma.notification.updateMany({
      where: {
        organizationId: tenant.organizationId,
        userId: tenant.userId,
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    sendData(res, { updated: result.count });
  }),
);

notificationsRouter.post(
  '/:notificationId/read',
  requirePermission('notifications:read'),
  validate({
    params: z.object({
      organizationId: z.string(),
      notificationId: z.string().min(1).max(64),
    }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { notificationId } = getValidated<{ notificationId: string }>(req, 'params');
    const result = await prisma.notification.updateMany({
      where: {
        id: notificationId,
        organizationId: tenant.organizationId,
        userId: tenant.userId,
      },
      data: { readAt: new Date() },
    });
    if (result.count === 0) throw notFound('Notification');
    res.status(204).end();
  }),
);

export const integrationsRouter = Router({ mergeParams: true });

integrationsRouter.get(
  '/',
  requirePermission('integrations:read'),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const integrations = await prisma.integration.findMany({
      where: { organizationId: tenant.organizationId },
      include: {
        connectedBy: { select: { id: true, name: true } },
      },
      orderBy: { provider: 'asc' },
    });
    sendData(
      res,
      integrations.map((integration) => ({
        ...integration,
        config: sanitizeIntegrationConfig(integration.config),
      })),
    );
  }),
);

const updateIntegrationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    status: z.enum(['CONNECTED', 'DISCONNECTED']).optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

integrationsRouter.patch(
  '/:integrationId',
  requirePermission('integrations:manage'),
  validate({
    params: z.object({
      organizationId: z.string(),
      integrationId: z.string().min(1).max(64),
    }),
    body: updateIntegrationSchema,
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { integrationId } = getValidated<{ integrationId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof updateIntegrationSchema>>(req, 'body');

    const existing = await prisma.integration.findFirst({
      where: { id: integrationId, organizationId: tenant.organizationId },
      select: { id: true, config: true, provider: true },
    });
    if (!existing) throw notFound('Integration');

    const mergedConfig =
      input.config && typeof existing.config === 'object' && existing.config !== null
        ? { ...(existing.config as Record<string, unknown>), ...input.config }
        : input.config;

    const updated = await prisma.$transaction(async (tx) => {
      const data: Prisma.IntegrationUpdateInput = {
        ...(input.name ? { name: input.name } : {}),
        ...(input.status
          ? {
              status: input.status,
              connectedBy:
                input.status === 'CONNECTED'
                  ? { connect: { id: tenant.userId } }
                  : { disconnect: true },
            }
          : {}),
        ...(mergedConfig !== undefined ? { config: mergedConfig as Prisma.InputJsonValue } : {}),
      };

      const record = await tx.integration.update({
        where: { id: existing.id },
        data,
        include: { connectedBy: { select: { id: true, name: true } } },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'integration.updated',
        entityType: 'Integration',
        entityId: existing.id,
        metadata: {
          provider: existing.provider,
          status: input.status ?? record.status,
          fields: Object.keys(input),
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return record;
    });

    sendData(res, {
      ...updated,
      config: sanitizeIntegrationConfig(updated.config),
    });
  }),
);
