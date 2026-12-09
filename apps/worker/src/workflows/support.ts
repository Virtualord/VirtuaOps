import type { Prisma } from '@virtuaops/database';
import { prisma } from '@virtuaops/database';
import type { NotificationType } from '@virtuaops/database';
import { publishRealtime } from '../realtime';

export async function writeAudit(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    actorType?: 'USER' | 'AI' | 'SYSTEM';
    actorUserId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorType: input.actorType ?? 'SYSTEM',
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
    },
  });
}

export interface NotificationInput {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
}

export async function notifyUser(
  tx: Prisma.TransactionClient,
  input: NotificationInput,
): Promise<string> {
  const notification = await tx.notification.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
    },
    select: { id: true },
  });
  return notification.id;
}

export async function publishNotification(notificationId: string): Promise<void> {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    select: {
      organizationId: true,
      userId: true,
      type: true,
      title: true,
      entityType: true,
      entityId: true,
    },
  });
  if (!notification) return;
  await publishRealtime(notification.organizationId, 'notification.created', {
    notificationId,
    userId: notification.userId,
    notificationType: notification.type,
    title: notification.title,
    entityType: notification.entityType,
    entityId: notification.entityId,
  });
}

/** Notifies the assigned agent, falling back to operations managers. */
export async function approvalReviewers(
  organizationId: string,
  assigneeId: string | null,
): Promise<string[]> {
  if (assigneeId) return [assigneeId];
  const managers = await prisma.membership.findMany({
    where: {
      organizationId,
      status: 'ACTIVE',
      role: { in: ['OWNER', 'ADMIN', 'MANAGER'] },
    },
    select: { userId: true },
    take: 5,
    orderBy: { createdAt: 'asc' },
  });
  return managers.map((membership) => membership.userId);
}
