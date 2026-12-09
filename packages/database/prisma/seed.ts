import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { PrismaClient, type Prisma } from '@prisma/client';
import { calculateInclusiveGst, DEMO_INVOICE_NOTICE, inclusiveTotal } from '@virtuaops/shared';
import { localHashEmbedding, toPgVector } from '@virtuaops/shared/embedding';
import { customerByKey, CUSTOMERS } from '../src/seed/customers';
import { productBySku, PRODUCTS } from '../src/seed/products';
import { DEMO_EMAIL, DEMO_PASSWORD, EMPLOYEES, ORGANIZATIONS } from '../src/seed/organizations';
import { ORDERS } from '../src/seed/orders';
import { TICKETS } from '../src/seed/tickets';
import { knowledgeDocuments } from '../src/seed/knowledge';
import { AI_RUNS, APPROVALS, AUDIT_LOGS, INTEGRATIONS, NOTIFICATIONS } from '../src/seed/ai';
import {
  DEMO_ORG_SLUGS,
  LEGACY_DEMO_ORG_SLUGS,
  type DemoOrgSlug,
  type SeedOrganization,
} from '../src/seed/types';

const prisma = new PrismaClient();

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
const uploadsRoot = fileURLToPath(new URL('../../../.data/uploads/seed', import.meta.url));

const PAYMENT_PROVIDERS: Record<string, string> = {
  UPI: 'Demo UPI simulator',
  CASH_ON_DELIVERY: 'Demo courier cash collection',
  CREDIT_CARD: 'Demo card simulator',
  DEBIT_CARD: 'Demo card simulator',
  NET_BANKING: 'Demo net banking simulator',
  WALLET: 'Demo wallet',
  NEFT: 'Demo bank transfer',
  IMPS: 'Demo bank transfer',
};

/**
 * Staff accounts created by the original single-workspace demo. They are
 * removed only when they have no memberships left, so an account that someone
 * attached to a non-demo workspace is never deleted.
 */
const LEGACY_DEMO_USER_EMAILS = [
  'elias@northstar.example',
  'priya@northstar.example',
  'jonah@northstar.example',
  'sofia@northstar.example',
];

interface SeededUser {
  id: string;
  name: string;
  email: string;
  title: string | null;
}

async function seedUsers(): Promise<Map<string, SeededUser>> {
  const passwordHash = await argon2.hash(DEMO_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const users = new Map<string, SeededUser>();
  for (const employee of EMPLOYEES) {
    const user = await prisma.user.upsert({
      where: { email: employee.email },
      update: {
        name: employee.name,
        title: employee.title,
        passwordHash,
        isDemo: true,
        isActive: true,
      },
      create: {
        email: employee.email,
        name: employee.name,
        title: employee.title,
        passwordHash,
        emailVerifiedAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1_000),
        lastLoginAt: new Date(Date.now() - 60 * 60 * 1_000),
        isDemo: true,
      },
    });
    users.set(employee.email, {
      id: user.id,
      name: user.name,
      email: user.email,
      title: user.title,
    });
  }
  return users;
}

async function seedKnowledge(
  org: SeedOrganization,
  organizationId: string,
  uploadedById: string,
): Promise<Map<string, string>> {
  const documentIds = new Map<string, string>();

  for (const document of knowledgeDocuments(org.slug)) {
    const content = document.chunks.join('\n\n');
    const fileName = `${org.slug}-${document.fileName}`;
    const directory = path.join(uploadsRoot, org.slug);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, document.fileName), content, 'utf8');

    const created = await prisma.knowledgeDocument.create({
      data: {
        organizationId,
        title: document.title,
        description: document.description,
        fileName,
        mimeType: 'text/markdown',
        sizeBytes: Buffer.byteLength(content),
        storageKey: `seed/${org.slug}/${document.fileName}`,
        contentHash: createHash('sha256').update(content).digest('hex'),
        status: document.status,
        version: 1,
        chunkCount: document.chunks.length,
        uploadedById,
        processedAt:
          document.status === 'READY' ? new Date(Date.now() - 20 * 24 * 60 * 60 * 1_000) : null,
        createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1_000),
      },
    });
    documentIds.set(document.title, created.id);

    for (const [index, chunk] of document.chunks.entries()) {
      await prisma.$executeRaw`
        INSERT INTO "DocumentChunk"
          ("id", "organizationId", "documentId", "chunkIndex", "content", "tokenCount", "metadata", "embedding", "createdAt")
        VALUES (
          ${randomUUID()},
          ${organizationId},
          ${created.id},
          ${index},
          ${chunk},
          ${chunk.split(/\s+/).length},
          ${JSON.stringify({ title: document.title, section: index + 1, demo: true })}::jsonb,
          ${toPgVector(localHashEmbedding(chunk))}::vector,
          ${new Date(Date.now() - 20 * 24 * 60 * 60 * 1_000)}
        )`;
    }
  }

  return documentIds;
}

async function seedOrganization(
  org: SeedOrganization,
  users: Map<string, SeededUser>,
  demoUser: SeededUser,
): Promise<void> {
  const slug = org.slug as DemoOrgSlug;
  const tickets = TICKETS[slug];
  const ticketSequence = Math.max(...tickets.map((ticket) => ticket.number));

  const organization = await prisma.organization.create({
    data: {
      name: org.name,
      slug: org.slug,
      plan: org.plan,
      timezone: org.timezone,
      locale: org.locale,
      currency: org.currency,
      country: org.country,
      gstin: org.gstin,
      billingState: org.billingState,
      billingAddress: {
        line1: `Demo office, ${org.city}`,
        city: org.city,
        state: org.billingState,
        pinCode: org.city === 'Bhopal' ? '462001' : org.city === 'Hyderabad' ? '500001' : '570001',
        country: 'IN',
      },
      isDemo: true,
      ticketSequence,
      settings: {
        supportEmail: org.supportEmail,
        businessHours: org.businessHours,
        aiInvestigationEnabled: true,
        approvalThreshold: org.approvalThreshold,
        description: org.description,
      },
    },
  });

  for (const employee of EMPLOYEES) {
    const membership = employee.memberships.find((entry) => entry.slug === slug);
    if (!membership) continue;
    const user = users.get(employee.email);
    if (!user) throw new Error(`Missing seeded user ${employee.email}`);
    await prisma.membership.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        role: membership.role,
        title: employee.title,
        status: 'ACTIVE',
        createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1_000),
      },
    });
  }

  const productIds = new Map<string, string>();
  for (const product of PRODUCTS[slug]) {
    const created = await prisma.product.create({
      data: {
        organizationId: organization.id,
        sku: product.sku,
        name: product.name,
        description: product.description,
        price: product.price,
        currency: org.currency,
        hsnCode: product.hsnCode,
        gstRate: product.gstRate,
        active: product.active ?? true,
        isDemo: true,
      },
    });
    productIds.set(created.sku, created.id);
  }

  const customerIds = new Map<string, string>();
  for (const customer of CUSTOMERS[slug]) {
    const created = await prisma.customer.create({
      data: {
        organizationId: organization.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company ?? null,
        gstin: customer.gstin ?? null,
        address: customer.address,
        status: customer.status,
        notes: customer.notes ?? null,
        tags: customer.tags,
        metadata: { source: 'demo_seed', city: customer.address.city },
        isDemo: true,
        createdAt: new Date(Date.now() - 75 * 24 * 60 * 60 * 1_000),
      },
    });
    customerIds.set(customer.key, created.id);
  }

  const orderIds = new Map<string, string>();
  const paymentIds = new Map<string, string>();
  const shipmentIds = new Map<string, string>();

  for (const order of ORDERS[slug]) {
    const customer = customerByKey(slug, order.customerKey);
    const customerId = customerIds.get(order.customerKey);
    if (!customerId) throw new Error(`Missing customer ${order.customerKey}`);

    const placeOfSupply = order.placeOfSupply ?? customer.address.state;
    const items = order.items.map((item) => {
      const product = productBySku(slug, item.sku);
      return {
        productId: productIds.get(item.sku),
        nameSnapshot: product.name,
        skuSnapshot: product.sku,
        quantity: item.quantity,
        unitPrice: product.price,
        hsnCode: product.hsnCode,
        gstRate: product.gstRate,
      };
    });
    const total = inclusiveTotal(
      items.map((item) => ({ unitPrice: item.unitPrice, quantity: item.quantity })),
    );
    const gst = calculateInclusiveGst(
      items.map((item) => ({
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        gstRate: item.gstRate,
      })),
      org.billingState,
      placeOfSupply,
    );
    const shippingAddress = order.shippingAddress ?? customer.address;

    const created = await prisma.order.create({
      data: {
        organizationId: organization.id,
        customerId,
        orderNumber: order.orderNumber,
        status: order.status,
        total,
        currency: org.currency,
        placeOfSupply,
        placedAt: order.placedAt,
        shippingAddress,
        notes: order.notes ?? null,
        metadata: { source: 'demo_seed', paymentMethod: order.payment.method },
        isDemo: true,
        createdAt: order.placedAt,
        items: { create: items },
        invoice: {
          create: {
            organizationId: organization.id,
            invoiceNumber: `INV-${order.orderNumber}`,
            invoiceDate: order.placedAt,
            placeOfSupply,
            gstin: org.gstin,
            taxableAmount: gst.taxableAmount,
            cgst: gst.cgst,
            sgst: gst.sgst,
            igst: gst.igst,
            totalTax: gst.totalTax,
            totalAmount: gst.totalAmount,
            currency: org.currency,
            billingAddress: customer.address,
            shippingAddress,
            notice: DEMO_INVOICE_NOTICE,
            isDemo: true,
            createdAt: order.placedAt,
          },
        },
      },
    });
    orderIds.set(order.orderNumber, created.id);

    const payment = await prisma.payment.create({
      data: {
        organizationId: organization.id,
        orderId: created.id,
        method: order.payment.method,
        status: order.payment.status,
        amount: total,
        currency: org.currency,
        reference: order.payment.reference,
        provider: PAYMENT_PROVIDERS[order.payment.method] ?? 'Demo simulator',
        notes: order.payment.notes ?? null,
        paidAt: order.payment.paidAt ?? null,
        refundedAmount: order.payment.refundedAmount ?? null,
        metadata: { source: 'demo_seed', simulated: true },
        isDemo: true,
        createdAt: order.placedAt,
      },
    });
    paymentIds.set(order.payment.reference, payment.id);

    if (order.failedPaymentAttempt) {
      await prisma.payment.create({
        data: {
          organizationId: organization.id,
          orderId: created.id,
          method: order.failedPaymentAttempt.method,
          status: order.failedPaymentAttempt.status,
          amount: total,
          currency: org.currency,
          reference: order.failedPaymentAttempt.reference,
          provider: PAYMENT_PROVIDERS[order.failedPaymentAttempt.method] ?? 'Demo simulator',
          notes: order.failedPaymentAttempt.notes ?? null,
          paidAt: order.failedPaymentAttempt.paidAt ?? null,
          metadata: { source: 'demo_seed', simulated: true, attempt: 'failed' },
          isDemo: true,
          createdAt: order.placedAt,
        },
      });
    }

    if (order.shipment) {
      const shipment = await prisma.shipment.create({
        data: {
          organizationId: organization.id,
          orderId: created.id,
          carrier: order.shipment.carrier,
          trackingNumber: order.shipment.trackingNumber,
          trackingUrl: null,
          status: order.shipment.status,
          estimatedDeliveryAt: order.shipment.estimatedDeliveryAt,
          deliveredAt: order.shipment.deliveredAt ?? null,
          lastLocation: order.shipment.lastLocation,
          events: order.shipment.events.map((event) => ({
            at: event.at.toISOString(),
            status: event.status,
            label: event.label,
            location: event.location,
          })),
          isDemo: true,
          createdAt: order.placedAt,
        },
      });
      shipmentIds.set(order.orderNumber, shipment.id);
    }
  }

  const ticketIds = new Map<number, string>();
  for (const ticket of tickets) {
    const customerId = customerIds.get(ticket.customerKey);
    if (!customerId) throw new Error(`Missing ticket customer ${ticket.customerKey}`);
    const assignee = ticket.assigneeEmail ? users.get(ticket.assigneeEmail) : null;
    const orderId = ticket.orderNumber ? orderIds.get(ticket.orderNumber) : null;

    const created = await prisma.ticket.create({
      data: {
        organizationId: organization.id,
        number: ticket.number,
        customerId,
        orderId: orderId ?? null,
        assigneeId: assignee?.id ?? null,
        createdById: demoUser.id,
        subject: ticket.subject,
        description: ticket.description,
        status: ticket.status,
        priority: ticket.priority,
        category: ticket.category,
        channel: ticket.channel,
        sentiment: ticket.sentiment,
        language: 'en',
        aiSummary: ticket.aiSummary ?? null,
        slaDueAt: ticket.slaDueAt,
        firstResponseAt: ticket.firstResponseAt ?? null,
        resolvedAt: ticket.resolvedAt ?? null,
        closedAt: ticket.closedAt ?? null,
        createdAt: ticket.createdAt,
        updatedAt: ticket.closedAt ?? ticket.resolvedAt ?? ticket.createdAt,
        messages: {
          create: ticket.messages.map((message) => {
            const author = message.authorEmail ? users.get(message.authorEmail) : null;
            return {
              organizationId: organization.id,
              authorUserId:
                message.authorType === 'USER' || message.authorType === 'AI'
                  ? (author?.id ?? null)
                  : null,
              authorType: message.authorType,
              visibility: message.visibility,
              body: message.body,
              metadata: { channel: ticket.channel, source: 'demo_seed' },
              createdAt: message.createdAt,
            };
          }),
        },
      },
    });
    ticketIds.set(ticket.number, created.id);
  }

  const documentIds = await seedKnowledge(org, organization.id, demoUser.id);

  const runIds = new Map<number, string>();
  for (const run of AI_RUNS[slug]) {
    const ticketId = ticketIds.get(run.ticketNumber);
    if (!ticketId) throw new Error(`Missing run ticket ${run.ticketNumber}`);
    const threadId = `ai-run:${randomUUID()}`;
    const created = await prisma.aIRun.create({
      data: {
        organizationId: organization.id,
        ticketId,
        status: run.status,
        currentStep: run.currentStep ?? null,
        threadId,
        model: run.model ?? null,
        input: { ticketId, trigger: 'ticket_created' },
        classification: json(run.classification),
        retrieval: run.retrieval ? json(run.retrieval) : undefined,
        investigation: run.investigation ? json(run.investigation) : undefined,
        proposal: run.proposal ? json(run.proposal) : undefined,
        output: run.output ? json(run.output) : undefined,
        error: run.error ?? null,
        startedAt: run.startedAt ?? null,
        completedAt: run.completedAt ?? null,
        createdAt: run.createdAt,
      },
    });
    runIds.set(run.ticketNumber, created.id);

    for (const [index, checkpoint] of run.checkpoints.entries()) {
      await prisma.aICheckpoint.create({
        data: {
          organizationId: organization.id,
          runId: created.id,
          threadId,
          checkpointId: `${created.id}-${index}`,
          step: checkpoint.step,
          state: json(checkpoint.state),
          createdAt: checkpoint.createdAt,
        },
      });
    }

    if (run.tools.length > 0) {
      await prisma.toolExecution.createMany({
        data: run.tools.map((tool) => ({
          organizationId: organization.id,
          runId: created.id,
          toolName: tool.toolName,
          arguments: json(tool.arguments),
          result: tool.result ? json(tool.result) : undefined,
          status: tool.status,
          startedAt: tool.createdAt,
          completedAt: tool.status === 'EXECUTED' ? tool.createdAt : null,
          createdAt: tool.createdAt,
        })),
      });
    }
  }

  const approvalIds = new Map<string, string>();
  for (const approval of APPROVALS[slug]) {
    const ticketId = ticketIds.get(approval.ticketNumber);
    if (!ticketId) throw new Error(`Missing approval ticket ${approval.ticketNumber}`);
    const requestedBy = approval.requestedByEmail
      ? (users.get(approval.requestedByEmail)?.id ?? null)
      : null;
    const decidedBy = approval.decidedByEmail
      ? (users.get(approval.decidedByEmail)?.id ?? null)
      : null;
    const created = await prisma.approval.create({
      data: {
        organizationId: organization.id,
        ticketId,
        runId: approval.runTicketNumber ? (runIds.get(approval.runTicketNumber) ?? null) : null,
        type: approval.type,
        status: approval.status,
        risk: approval.risk,
        title: approval.title,
        description: approval.description,
        proposedAction: json(approval.proposedAction),
        evidence: json(approval.evidence),
        requestedById: requestedBy,
        decidedById: decidedBy,
        decisionNote: approval.decisionNote ?? null,
        idempotencyKey: `seed-${slug}-${approval.key}`,
        executionResult: approval.executionResult ? json(approval.executionResult) : undefined,
        requestedAt: approval.requestedAt,
        decidedAt: approval.decidedAt ?? null,
        executedAt: approval.executedAt ?? null,
        expiresAt: new Date(approval.requestedAt.getTime() + 72 * 60 * 60 * 1_000),
      },
    });
    approvalIds.set(approval.key, created.id);
  }

  for (const notification of NOTIFICATIONS[slug]) {
    const user = users.get(notification.userEmail);
    if (!user) throw new Error(`Missing notification user ${notification.userEmail}`);
    let entityType: string | null = null;
    let entityId: string | null = null;
    if (notification.approvalKey) {
      entityType = 'Approval';
      entityId = approvalIds.get(notification.approvalKey) ?? null;
    } else if (notification.ticketNumber) {
      entityType = 'Ticket';
      entityId = ticketIds.get(notification.ticketNumber) ?? null;
    } else if (notification.runTicketNumber) {
      entityType = 'AIRun';
      entityId = runIds.get(notification.runTicketNumber) ?? null;
    }

    await prisma.notification.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        entityType,
        entityId,
        readAt: notification.readAt ?? null,
        createdAt: notification.createdAt,
      },
    });
  }

  for (const log of AUDIT_LOGS[slug]) {
    const actor = log.actorEmail ? users.get(log.actorEmail) : null;
    let entityId: string | null = null;
    if (log.ticketNumber) entityId = ticketIds.get(log.ticketNumber) ?? null;
    else if (log.orderNumber) entityId = orderIds.get(log.orderNumber) ?? null;
    else if (log.runTicketNumber) entityId = runIds.get(log.runTicketNumber) ?? null;
    else if (log.approvalKey) entityId = approvalIds.get(log.approvalKey) ?? null;
    else if (log.entityType === 'KnowledgeDocument' && typeof log.metadata.title === 'string') {
      entityId = documentIds.get(log.metadata.title) ?? null;
    }

    await prisma.auditLog.create({
      data: {
        organizationId: organization.id,
        actorType: log.actorType,
        actorUserId: actor?.id ?? null,
        action: log.action,
        entityType: log.entityType,
        entityId,
        metadata: json({ ...log.metadata, demo: true }),
        ipAddress: '127.0.0.1',
        userAgent: 'VirtuaOps demo seed',
        createdAt: log.createdAt,
      },
    });
  }

  for (const integration of INTEGRATIONS[slug]) {
    const connectedBy = integration.connectedByEmail
      ? (users.get(integration.connectedByEmail)?.id ?? null)
      : null;
    await prisma.integration.create({
      data: {
        organizationId: organization.id,
        provider: integration.provider,
        name: integration.name,
        status: integration.status,
        config: json({ ...integration.config, demo: true }),
        scopes: integration.scopes,
        connectedById: connectedBy,
        lastSyncedAt: integration.lastSyncedAt ?? null,
      },
    });
  }

  console.info(
    `Seeded ${org.name}: ${ORDERS[slug].length} orders, ${tickets.length} tickets, ` +
      `${knowledgeDocuments(slug).length} documents.`,
  );
}

async function main(): Promise<void> {
  console.info('Seeding VirtuaOps India-first demo data...');

  // Only known demo workspaces are reset. Non-demo organizations and their
  // records are never touched. Cascades remove the workspace's own children.
  await prisma.organization.deleteMany({
    where: { slug: { in: [...DEMO_ORG_SLUGS, ...LEGACY_DEMO_ORG_SLUGS] } },
  });
  await prisma.user.deleteMany({
    where: {
      email: { in: LEGACY_DEMO_USER_EMAILS },
      memberships: { none: {} },
    },
  });

  const users = await seedUsers();
  const demoUser = users.get(DEMO_EMAIL);
  if (!demoUser) throw new Error('Demo user was not seeded');
  // The uploads directory contains only generated demo knowledge files.
  await rm(uploadsRoot, { recursive: true, force: true });
  await mkdir(uploadsRoot, { recursive: true });

  for (const org of ORGANIZATIONS) {
    await seedOrganization(org, users, demoUser);
  }

  console.info('Seed complete.');
  console.info('Demo login: demo@virtuaops.ai / VirtuaOps!2026');
  console.info(
    `Organizations: ${ORGANIZATIONS.map((org) => `${org.name} (${org.slug})`).join(', ')}`,
  );
  console.info(
    `Products: ${Object.values(PRODUCTS).reduce((total, products) => total + products.length, 0)} · ` +
      `Customers: ${Object.values(CUSTOMERS).reduce((total, customers) => total + customers.length, 0)} · ` +
      `Orders: ${Object.values(ORDERS).reduce((total, orders) => total + orders.length, 0)} · ` +
      `Tickets: ${Object.values(TICKETS).reduce((total, tickets) => total + tickets.length, 0)}`,
  );
  console.info('Currency: INR (₹) · Locale: en-IN · Timezone: Asia/Kolkata');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
