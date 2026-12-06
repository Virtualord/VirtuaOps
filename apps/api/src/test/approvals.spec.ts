import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@virtuaops/database';
import { createApp } from '../app';
import { hashPassword } from '../auth/password';
import { ApiClient, PASSWORD, register, uniqueSuffix } from './helpers';

const app = createApp();
const emails: string[] = [];
const slugs: string[] = [];

afterAll(async () => {
  if (slugs.length > 0) {
    await prisma.organization.deleteMany({ where: { slug: { in: slugs } } });
  }
  if (emails.length > 0) {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
  }
  await prisma.$disconnect();
});

describe('approval decisions', () => {
  it('enforces separation of duties, single decisions and required rejection reasons', async () => {
    const ownerClient = await ApiClient.create(app);
    const owner = await register(ownerClient, { name: 'Approval Owner' });
    emails.push(owner.email);
    slugs.push(owner.organizationSlug);

    const suffix = uniqueSuffix();
    const approverEmail = `approver-${suffix}@example.test`;
    emails.push(approverEmail);
    const approver = await prisma.user.create({
      data: {
        name: 'Second Approver',
        email: approverEmail,
        passwordHash: await hashPassword(PASSWORD),
        emailVerifiedAt: new Date(),
        memberships: {
          create: {
            organizationId: owner.organizationId,
            role: 'ADMIN',
            status: 'ACTIVE',
          },
        },
      },
      select: { id: true },
    });

    const customer = await ownerClient
      .post(`/api/v1/organizations/${owner.organizationId}/customers`, {
        name: 'Refund Customer',
        email: `refund-${suffix}@example.test`,
      })
      .expect(201);

    const ticket = await ownerClient
      .post(`/api/v1/organizations/${owner.organizationId}/tickets`, {
        customerId: customer.body.data.id,
        subject: 'Refund request above threshold',
        description: 'Customer returned the jacket and the inspection passed.',
        priority: 'HIGH',
        category: 'REFUND_REQUEST',
      })
      .expect(201);

    const ownApproval = await prisma.approval.create({
      data: {
        organizationId: owner.organizationId,
        ticketId: ticket.body.data.id,
        type: 'REFUND',
        risk: 'HIGH',
        title: 'Refund $168.00',
        description: 'Refund to the original payment method.',
        proposedAction: { amountCents: 16_800, currency: 'USD' },
        requestedById: owner.userId,
        idempotencyKey: `test-self-${randomUUID()}`,
        expiresAt: new Date(Date.now() + 60 * 60 * 1_000),
      },
      select: { id: true },
    });

    const selfDecision = await ownerClient
      .post(`/api/v1/organizations/${owner.organizationId}/approvals/${ownApproval.id}/approve`, {
        note: 'Approving my own request',
      })
      .expect(409);
    expect(selfDecision.body.error.code).toBe('APPROVAL_SELF_DECISION');

    const approverClient = await ApiClient.create(app);
    await approverClient
      .post('/api/v1/auth/login', { email: approverEmail, password: PASSWORD })
      .expect(200);

    const approved = await approverClient
      .post(`/api/v1/organizations/${owner.organizationId}/approvals/${ownApproval.id}/approve`, {
        note: 'Verified against the returns policy.',
      })
      .expect(200);
    expect(approved.body.data.status).toBe('APPROVED');
    expect(approved.body.data.decidedBy.id).toBe(approver.id);

    const duplicate = await approverClient
      .post(`/api/v1/organizations/${owner.organizationId}/approvals/${ownApproval.id}/approve`, {})
      .expect(409);
    expect(duplicate.body.error.code).toBe('APPROVAL_ALREADY_DECIDED');

    const audit = await prisma.auditLog.findFirst({
      where: {
        organizationId: owner.organizationId,
        entityType: 'Approval',
        entityId: ownApproval.id,
        action: 'approval.approved',
      },
    });
    expect(audit?.actorUserId).toBe(approver.id);

    const rejectedApproval = await prisma.approval.create({
      data: {
        organizationId: owner.organizationId,
        ticketId: ticket.body.data.id,
        type: 'RESHIPMENT',
        risk: 'MEDIUM',
        title: 'Priority reshipment',
        description: 'Replace the delayed shipment.',
        proposedAction: { carrier: 'FedEx', service: 'Priority Overnight' },
        idempotencyKey: `test-reject-${randomUUID()}`,
      },
      select: { id: true },
    });

    const shortReason = await ownerClient
      .post(
        `/api/v1/organizations/${owner.organizationId}/approvals/${rejectedApproval.id}/reject`,
        { note: 'No' },
      )
      .expect(422);
    expect(shortReason.body.error.code).toBe('VALIDATION_ERROR');

    const rejected = await ownerClient
      .post(
        `/api/v1/organizations/${owner.organizationId}/approvals/${rejectedApproval.id}/reject`,
        { note: 'Carrier confirmed the parcel is still in transit.' },
      )
      .expect(200);
    expect(rejected.body.data.status).toBe('REJECTED');
  });
});
