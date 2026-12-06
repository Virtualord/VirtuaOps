import type { Prisma } from '@virtuaops/database';
import type { NotificationType } from '@virtuaops/database';
import { enqueueOutbox } from './outbox';

interface NotificationInput {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
}

export async function notify(
  tx: Prisma.TransactionClient,
  input: NotificationInput,
): Promise<void> {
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

  await enqueueOutbox(tx, {
    organizationId: input.organizationId,
    type: 'notification.created',
    aggregateType: 'Notification',
    aggregateId: notification.id,
    payload: {
      notificationId: notification.id,
      userId: input.userId,
      notificationType: input.type,
      title: input.title,
    },
  });
}
