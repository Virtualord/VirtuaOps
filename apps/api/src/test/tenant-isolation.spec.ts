import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@virtuaops/database';
import { createApp } from '../app';
import { ApiClient, register } from './helpers';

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

describe('tenant isolation', () => {
  it('does not leak customers or tickets across organizations', async () => {
    const clientA = await ApiClient.create(app);
    const accountA = await register(clientA, { name: 'Owner A' });
    emails.push(accountA.email);
    slugs.push(accountA.organizationSlug);

    const clientB = await ApiClient.create(app);
    const accountB = await register(clientB, { name: 'Owner B' });
    emails.push(accountB.email);
    slugs.push(accountB.organizationSlug);

    const customer = await clientA
      .post(`/api/v1/organizations/${accountA.organizationId}/customers`, {
        name: 'Boundary Customer',
        email: `boundary-${accountB.organizationSlug}@example.test`,
        company: 'Tenant A only',
      })
      .expect(201);

    const ticket = await clientA
      .post(`/api/v1/organizations/${accountA.organizationId}/tickets`, {
        customerId: customer.body.data.id,
        subject: 'Tenant A private ticket',
        description: 'This should never appear in the other workspace.',
        priority: 'HIGH',
        category: 'OTHER',
      })
      .expect(201);

    // A membership in one organization cannot be used to address another one.
    await clientA.get(`/api/v1/organizations/${accountB.organizationId}/tickets`).expect(404);

    // Even with a valid membership, another organization's ticket is invisible.
    await clientB
      .get(`/api/v1/organizations/${accountB.organizationId}/tickets/${ticket.body.data.id}`)
      .expect(404);

    const ownTickets = await clientB
      .get(`/api/v1/organizations/${accountB.organizationId}/tickets`)
      .expect(200);
    expect(ownTickets.body.meta.total).toBe(0);

    const aTickets = await clientA
      .get(`/api/v1/organizations/${accountA.organizationId}/tickets`)
      .expect(200);
    expect(aTickets.body.meta.total).toBe(1);

    // Optimistic concurrency: a stale version cannot overwrite newer edits.
    const stale = await clientA
      .patch(`/api/v1/organizations/${accountA.organizationId}/tickets/${ticket.body.data.id}`, {
        subject: 'Stale update attempt',
        version: 99,
      })
      .expect(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const fresh = await clientA
      .patch(`/api/v1/organizations/${accountA.organizationId}/tickets/${ticket.body.data.id}`, {
        subject: 'Updated by tenant A',
        version: 1,
      })
      .expect(200);
    expect(fresh.body.data.subject).toBe('Updated by tenant A');
    expect(fresh.body.data.version).toBe(2);
  });
});
