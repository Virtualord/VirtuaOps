import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import {
  AI_RUN_STATUSES,
  type AIRunStatus,
  type ApprovalStatus,
  type ApprovalType,
  type DocumentStatus,
  type MessageAuthorType,
  type MessageVisibility,
  type OrderStatus,
  type ShipmentStatus,
  type TicketCategory,
  type TicketChannel,
  type TicketPriority,
  type TicketStatus,
} from '@virtuaops/shared';
import { localHashEmbedding } from '@virtuaops/shared/embedding';
import {
  AuditActorType,
  IntegrationProvider,
  IntegrationStatus,
  NotificationType,
  PrismaClient,
  Role,
} from '@prisma/client';

const prisma = new PrismaClient();
const DEMO_ORG_SLUG = 'northstar-supply';
const DEMO_PASSWORD = 'VirtuaOps!2026';
const now = new Date();
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);
const daysAgo = (days: number) => hoursAgo(days * 24);

interface OrderSeed {
  number: string;
  customerEmail: string;
  status: OrderStatus;
  placedAt: Date;
  totalCents: number;
  items: Array<{ sku: string; quantity: number; unitPriceCents: number }>;
  address: Record<string, string>;
  shipping?: {
    carrier: string;
    trackingNumber: string;
    status: ShipmentStatus;
    estimatedDeliveryAt: Date;
    deliveredAt?: Date;
    lastLocation: string;
    events: Array<{ at: string; label: string; location: string; status: string }>;
  };
}

interface TicketSeed {
  number: number;
  customerEmail: string;
  orderNumber?: string;
  assigneeEmail?: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory;
  channel: TicketChannel;
  createdAt: Date;
  firstResponseAt?: Date;
  resolvedAt?: Date;
  slaDueAt: Date;
  aiSummary?: string;
  sentiment: string;
  messages: Array<{
    authorType: MessageAuthorType;
    authorEmail?: string;
    visibility: MessageVisibility;
    body: string;
    createdAt: Date;
  }>;
}

async function main(): Promise<void> {
  console.info('Seeding VirtuaOps demo data...');

  await prisma.organization.deleteMany({ where: { slug: DEMO_ORG_SLUG } });

  const passwordHash = await argon2.hash(DEMO_PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const people = [
    {
      email: 'demo@virtuaops.ai',
      name: 'Maya Chen',
      title: 'Head of Operations',
      role: Role.OWNER,
    },
    {
      email: 'elias@northstar.example',
      name: 'Elias Ward',
      title: 'Support Lead',
      role: Role.ADMIN,
    },
    {
      email: 'priya@northstar.example',
      name: 'Priya Raman',
      title: 'CX Manager',
      role: Role.MANAGER,
    },
    {
      email: 'jonah@northstar.example',
      name: 'Jonah Kim',
      title: 'Senior Support Specialist',
      role: Role.AGENT,
    },
    {
      email: 'sofia@northstar.example',
      name: 'Sofia Alvarez',
      title: 'Finance Analyst',
      role: Role.VIEWER,
    },
  ] as const;

  const users = new Map<string, { id: string; name: string }>();
  for (const person of people) {
    const user = await prisma.user.upsert({
      where: { email: person.email },
      update: { name: person.name, title: person.title, passwordHash },
      create: {
        email: person.email,
        name: person.name,
        title: person.title,
        passwordHash,
        emailVerifiedAt: daysAgo(90),
        lastLoginAt: hoursAgo(1),
      },
    });
    users.set(person.email, { id: user.id, name: user.name });
  }

  const organization = await prisma.organization.create({
    data: {
      name: 'Northstar Supply Co.',
      slug: DEMO_ORG_SLUG,
      plan: 'SCALE',
      timezone: 'America/New_York',
      ticketSequence: 1032,
      settings: {
        supportEmail: 'support@northstar.example',
        businessHours: 'Mon–Fri, 9:00–18:00 ET',
        aiInvestigationEnabled: true,
        approvalThresholdCents: 10_000,
      },
    },
  });

  await prisma.membership.createMany({
    data: people.map((person) => ({
      organizationId: organization.id,
      userId: users.get(person.email)!.id,
      role: person.role,
      title: person.title,
      status: 'ACTIVE',
      createdAt: daysAgo(60),
    })),
  });

  const maya = users.get('demo@virtuaops.ai')!;
  const priya = users.get('priya@northstar.example')!;
  const elias = users.get('elias@northstar.example')!;

  const products = [
    {
      sku: 'NS-LUG-020',
      name: 'Nimbus Carry-On 20"',
      description: 'Weather-resistant polycarbonate carry-on with silent spinner wheels.',
      priceCents: 24_900,
    },
    {
      sku: 'NS-LUG-031',
      name: 'Meridian Weekender',
      description: 'Waxed canvas weekender with a padded laptop sleeve.',
      priceCents: 18_900,
    },
    {
      sku: 'NS-ORG-004',
      name: 'Field Notes Organizer',
      description: 'Modular travel organizer for cables, documents and small essentials.',
      priceCents: 4_800,
    },
    {
      sku: 'NS-APP-112',
      name: 'Alpine Shell Jacket',
      description: 'Three-layer waterproof shell with sealed seams.',
      priceCents: 16_800,
    },
    {
      sku: 'NS-OUT-750',
      name: 'Trail Flask 750ml',
      description: 'Double-wall insulated bottle with a leak-resistant lid.',
      priceCents: 3_600,
    },
    {
      sku: 'NS-BAG-028',
      name: 'Transit Pack 28L',
      description: 'Everyday commuter pack with a structured tech compartment.',
      priceCents: 13_900,
    },
  ];

  const productBySku = new Map<string, { id: string; name: string; priceCents: number }>();
  for (const product of products) {
    const created = await prisma.product.create({
      data: {
        organizationId: organization.id,
        sku: product.sku,
        name: product.name,
        description: product.description,
        priceCents: product.priceCents,
        currency: 'USD',
        active: true,
      },
    });
    productBySku.set(created.sku, {
      id: created.id,
      name: created.name,
      priceCents: created.priceCents,
    });
  }

  const customers = [
    {
      name: 'Amara Okafor',
      email: 'amara.okafor@example.com',
      company: 'Lumen Studio',
      phone: '+1 415 555 0142',
      status: 'VIP' as const,
      tags: ['high-value', 'repeat'],
    },
    {
      name: 'Daniel Brooks',
      email: 'daniel.brooks@example.com',
      company: null,
      phone: '+1 503 555 0188',
      status: 'ACTIVE' as const,
      tags: ['returns'],
    },
    {
      name: 'Mei Lin',
      email: 'mei.lin@example.com',
      company: 'Atelier North',
      phone: '+1 646 555 0119',
      status: 'ACTIVE' as const,
      tags: ['wholesale'],
    },
    {
      name: 'Lucas Ferreira',
      email: 'lucas.ferreira@example.com',
      company: null,
      phone: '+1 512 555 0174',
      status: 'AT_RISK' as const,
      tags: ['delivery-issue'],
    },
    {
      name: 'Hana Sato',
      email: 'hana.sato@example.com',
      company: null,
      phone: '+1 206 555 0163',
      status: 'ACTIVE' as const,
      tags: [],
    },
    {
      name: 'Noah Williams',
      email: 'noah.williams@example.com',
      company: 'Fieldwork Co.',
      phone: '+1 312 555 0107',
      status: 'ACTIVE' as const,
      tags: ['product-feedback'],
    },
    {
      name: 'Ines Duarte',
      email: 'ines.duarte@example.com',
      company: 'Duarte & Co.',
      phone: '+1 917 555 0191',
      status: 'VIP' as const,
      tags: ['high-value', 'billing'],
    },
    {
      name: 'Ravi Menon',
      email: 'ravi.menon@example.com',
      company: null,
      phone: '+1 617 555 0132',
      status: 'ACTIVE' as const,
      tags: [],
    },
    {
      name: 'Nadia Petrov',
      email: 'nadia.petrov@example.com',
      company: 'Studio Petrov',
      phone: '+1 718 555 0155',
      status: 'ACTIVE' as const,
      tags: ['repeat'],
    },
  ];

  const customerByEmail = new Map<string, { id: string; name: string }>();
  for (const [index, customer] of customers.entries()) {
    const created = await prisma.customer.create({
      data: {
        organizationId: organization.id,
        name: customer.name,
        email: customer.email,
        company: customer.company,
        phone: customer.phone,
        status: customer.status,
        tags: customer.tags,
        createdAt: daysAgo(120 - index * 7),
        notes:
          index === 0
            ? 'VIP customer. Prefers concise email updates and proactive delivery notices.'
            : index === 3
              ? 'Recent carrier exception. Handle with care and confirm delivery location.'
              : null,
      },
    });
    customerByEmail.set(created.email, { id: created.id, name: created.name });
  }

  const orderSeeds: OrderSeed[] = [
    {
      number: 'ORD-1018',
      customerEmail: 'amara.okafor@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(12),
      totalCents: 24_900,
      items: [{ sku: 'NS-LUG-020', quantity: 1, unitPriceCents: 24_900 }],
      address: {
        line1: '88 Hayes Street',
        line2: 'Apt 4B',
        city: 'San Francisco',
        region: 'CA',
        postalCode: '94102',
        country: 'US',
      },
      shipping: {
        carrier: 'FedEx',
        trackingNumber: 'FX-4417-8892',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(9),
        deliveredAt: daysAgo(9),
        lastLocation: 'Front desk, San Francisco, CA',
        events: [
          {
            at: daysAgo(11).toISOString(),
            label: 'Picked up by carrier',
            location: 'Oakland, CA',
            status: 'IN_TRANSIT',
          },
          {
            at: daysAgo(9).toISOString(),
            label: 'Delivered',
            location: 'Front desk, San Francisco, CA',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1019',
      customerEmail: 'mei.lin@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(9),
      totalCents: 9_600,
      items: [{ sku: 'NS-ORG-004', quantity: 2, unitPriceCents: 4_800 }],
      address: {
        line1: '24 Bowery',
        line2: 'Floor 3',
        city: 'New York',
        region: 'NY',
        postalCode: '10013',
        country: 'US',
      },
      shipping: {
        carrier: 'UPS',
        trackingNumber: '1Z-8842-0192',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(5),
        deliveredAt: daysAgo(5),
        lastLocation: 'New York, NY',
        events: [
          {
            at: daysAgo(7).toISOString(),
            label: 'In transit',
            location: 'Secaucus, NJ',
            status: 'IN_TRANSIT',
          },
          {
            at: daysAgo(5).toISOString(),
            label: 'Delivered',
            location: 'New York, NY',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1020',
      customerEmail: 'lucas.ferreira@example.com',
      status: 'SHIPPED',
      placedAt: daysAgo(5),
      totalCents: 13_900,
      items: [{ sku: 'NS-BAG-028', quantity: 1, unitPriceCents: 13_900 }],
      address: {
        line1: '410 Rainey Street',
        city: 'Austin',
        region: 'TX',
        postalCode: '78701',
        country: 'US',
      },
      shipping: {
        carrier: 'UPS',
        trackingNumber: '1Z-9904-7731',
        status: 'FAILED',
        estimatedDeliveryAt: daysAgo(1),
        lastLocation: 'Austin, TX',
        events: [
          {
            at: daysAgo(4).toISOString(),
            label: 'Departed facility',
            location: 'Dallas, TX',
            status: 'IN_TRANSIT',
          },
          {
            at: daysAgo(1).toISOString(),
            label: 'Delivery attempted — no access code',
            location: 'Austin, TX',
            status: 'FAILED',
          },
        ],
      },
    },
    {
      number: 'ORD-1021',
      customerEmail: 'daniel.brooks@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(16),
      totalCents: 16_800,
      items: [{ sku: 'NS-APP-112', quantity: 1, unitPriceCents: 16_800 }],
      address: {
        line1: '715 SE Alder Street',
        city: 'Portland',
        region: 'OR',
        postalCode: '97214',
        country: 'US',
      },
      shipping: {
        carrier: 'FedEx',
        trackingNumber: 'FX-2291-4430',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(13),
        deliveredAt: daysAgo(13),
        lastLocation: 'Portland, OR',
        events: [
          {
            at: daysAgo(13).toISOString(),
            label: 'Delivered',
            location: 'Portland, OR',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1022',
      customerEmail: 'hana.sato@example.com',
      status: 'PROCESSING',
      placedAt: hoursAgo(30),
      totalCents: 3_600,
      items: [{ sku: 'NS-OUT-750', quantity: 1, unitPriceCents: 3_600 }],
      address: {
        line1: '901 Pine Street',
        city: 'Seattle',
        region: 'WA',
        postalCode: '98101',
        country: 'US',
      },
    },
    {
      number: 'ORD-1023',
      customerEmail: 'noah.williams@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(11),
      totalCents: 3_600,
      items: [{ sku: 'NS-OUT-750', quantity: 1, unitPriceCents: 3_600 }],
      address: {
        line1: '1440 N Milwaukee Ave',
        city: 'Chicago',
        region: 'IL',
        postalCode: '60622',
        country: 'US',
      },
      shipping: {
        carrier: 'USPS',
        trackingNumber: '9400-1102-8893',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(8),
        deliveredAt: daysAgo(8),
        lastLocation: 'Chicago, IL',
        events: [
          {
            at: daysAgo(8).toISOString(),
            label: 'Delivered',
            location: 'Chicago, IL',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1024',
      customerEmail: 'amara.okafor@example.com',
      status: 'SHIPPED',
      placedAt: daysAgo(4),
      totalCents: 24_900,
      items: [{ sku: 'NS-LUG-020', quantity: 1, unitPriceCents: 24_900 }],
      address: {
        line1: '88 Hayes Street',
        line2: 'Apt 4B',
        city: 'San Francisco',
        region: 'CA',
        postalCode: '94102',
        country: 'US',
      },
      shipping: {
        carrier: 'FedEx',
        trackingNumber: 'FX-7712-1190',
        status: 'IN_TRANSIT',
        estimatedDeliveryAt: daysAgo(1),
        lastLocation: 'FedEx regional hub, Sacramento, CA',
        events: [
          {
            at: daysAgo(3).toISOString(),
            label: 'Picked up',
            location: 'Oakland, CA',
            status: 'IN_TRANSIT',
          },
          {
            at: daysAgo(2).toISOString(),
            label: 'Arrived at regional hub',
            location: 'Sacramento, CA',
            status: 'IN_TRANSIT',
          },
          {
            at: hoursAgo(20).toISOString(),
            label: 'Operational delay at regional hub',
            location: 'Sacramento, CA',
            status: 'FAILED',
          },
        ],
      },
    },
    {
      number: 'ORD-1025',
      customerEmail: 'ines.duarte@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(7),
      totalCents: 33_300,
      items: [
        { sku: 'NS-LUG-031', quantity: 1, unitPriceCents: 18_900 },
        { sku: 'NS-ORG-004', quantity: 3, unitPriceCents: 4_800 },
      ],
      address: {
        line1: '65 Greene Street',
        city: 'New York',
        region: 'NY',
        postalCode: '10012',
        country: 'US',
      },
      shipping: {
        carrier: 'FedEx',
        trackingNumber: 'FX-8830-2201',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(4),
        deliveredAt: daysAgo(4),
        lastLocation: 'New York, NY',
        events: [
          {
            at: daysAgo(4).toISOString(),
            label: 'Delivered',
            location: 'New York, NY',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1026',
      customerEmail: 'ravi.menon@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(3),
      totalCents: 18_900,
      items: [{ sku: 'NS-LUG-031', quantity: 1, unitPriceCents: 18_900 }],
      address: {
        line1: '55 Brattle Square',
        city: 'Cambridge',
        region: 'MA',
        postalCode: '02138',
        country: 'US',
      },
      shipping: {
        carrier: 'UPS',
        trackingNumber: '1Z-4401-8820',
        status: 'DELIVERED',
        estimatedDeliveryAt: hoursAgo(8),
        deliveredAt: hoursAgo(8),
        lastLocation: 'Cambridge, MA',
        events: [
          {
            at: hoursAgo(8).toISOString(),
            label: 'Delivered',
            location: 'Cambridge, MA',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1029',
      customerEmail: 'amara.okafor@example.com',
      status: 'DELIVERED',
      placedAt: daysAgo(8),
      totalCents: 24_900,
      items: [{ sku: 'NS-LUG-020', quantity: 1, unitPriceCents: 24_900 }],
      address: {
        line1: '88 Hayes Street',
        line2: 'Apt 4B',
        city: 'San Francisco',
        region: 'CA',
        postalCode: '94102',
        country: 'US',
      },
      shipping: {
        carrier: 'FedEx',
        trackingNumber: 'FX-1188-3374',
        status: 'DELIVERED',
        estimatedDeliveryAt: daysAgo(5),
        deliveredAt: daysAgo(5),
        lastLocation: 'Front desk, San Francisco, CA',
        events: [
          {
            at: daysAgo(5).toISOString(),
            label: 'Delivered — front desk',
            location: 'San Francisco, CA',
            status: 'DELIVERED',
          },
        ],
      },
    },
    {
      number: 'ORD-1030',
      customerEmail: 'mei.lin@example.com',
      status: 'PROCESSING',
      placedAt: hoursAgo(20),
      totalCents: 18_900,
      items: [{ sku: 'NS-LUG-031', quantity: 1, unitPriceCents: 18_900 }],
      address: {
        line1: '24 Bowery',
        line2: 'Floor 3',
        city: 'New York',
        region: 'NY',
        postalCode: '10013',
        country: 'US',
      },
    },
    {
      number: 'ORD-1032',
      customerEmail: 'daniel.brooks@example.com',
      status: 'CANCELLED',
      placedAt: daysAgo(2),
      totalCents: 4_800,
      items: [{ sku: 'NS-ORG-004', quantity: 1, unitPriceCents: 4_800 }],
      address: {
        line1: '715 SE Alder Street',
        city: 'Portland',
        region: 'OR',
        postalCode: '97214',
        country: 'US',
      },
    },
  ];

  const orderByNumber = new Map<string, { id: string; shipmentId?: string }>();
  for (const seed of orderSeeds) {
    const customer = customerByEmail.get(seed.customerEmail);
    if (!customer) throw new Error(`Unknown seed customer ${seed.customerEmail}`);

    const order = await prisma.order.create({
      data: {
        organizationId: organization.id,
        customerId: customer.id,
        orderNumber: seed.number,
        status: seed.status,
        totalCents: seed.totalCents,
        currency: 'USD',
        placedAt: seed.placedAt,
        createdAt: seed.placedAt,
        shippingAddress: seed.address,
        items: {
          create: seed.items.map((item) => {
            const product = productBySku.get(item.sku);
            if (!product) throw new Error(`Unknown seed product ${item.sku}`);
            return {
              productId: product.id,
              nameSnapshot: product.name,
              skuSnapshot: item.sku,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents,
            };
          }),
        },
      },
    });

    let shipmentId: string | undefined;
    if (seed.shipping) {
      const shipment = await prisma.shipment.create({
        data: {
          organizationId: organization.id,
          orderId: order.id,
          carrier: seed.shipping.carrier,
          trackingNumber: seed.shipping.trackingNumber,
          trackingUrl: `https://tracking.example.com/${seed.shipping.trackingNumber}`,
          status: seed.shipping.status,
          estimatedDeliveryAt: seed.shipping.estimatedDeliveryAt,
          deliveredAt: seed.shipping.deliveredAt ?? null,
          lastLocation: seed.shipping.lastLocation,
          events: seed.shipping.events,
          createdAt: seed.placedAt,
        },
      });
      shipmentId = shipment.id;
    }

    orderByNumber.set(seed.number, { id: order.id, shipmentId });
  }

  const ticketSeeds: TicketSeed[] = [
    {
      number: 1024,
      customerEmail: 'amara.okafor@example.com',
      orderNumber: 'ORD-1024',
      assigneeEmail: 'jonah@northstar.example',
      subject: "My order ORD-1024 hasn't arrived",
      description:
        "Hi — my Nimbus Carry-On was supposed to arrive yesterday. Tracking has not moved from the Sacramento hub for almost a day. I need it for a trip on Friday. Can you tell me what's happening?",
      status: 'WAITING_FOR_APPROVAL',
      priority: 'HIGH',
      category: 'DELIVERY_ISSUE',
      channel: 'EMAIL',
      createdAt: hoursAgo(20),
      firstResponseAt: hoursAgo(18),
      slaDueAt: hoursAgo(-4),
      sentiment: 'FRUSTRATED',
      aiSummary:
        'Shipment FX-7712-1190 is delayed at a FedEx regional hub, 24 hours past the promised delivery date. Policy allows a priority reshipment for a VIP customer when a shipment is delayed more than one business day, pending manager approval.',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: "Hi — my order ORD-1024 hasn't arrived. It was supposed to be delivered yesterday. The tracking hasn't updated since it reached Sacramento. I leave Friday morning and really need the suitcase. What can you do?",
          createdAt: hoursAgo(20),
        },
        {
          authorType: 'AI',
          visibility: 'INTERNAL',
          body: 'Investigation summary: order ORD-1024 is shipped. Shipment FX-7712-1190 is in transit and 24h past its estimated delivery. The latest carrier event is an operational delay at the Sacramento hub. Shipping policy §3 permits a priority reshipment when a delivery is more than one business day late. A human approval has been requested.',
          createdAt: hoursAgo(19),
        },
        {
          authorType: 'USER',
          authorEmail: 'jonah@northstar.example',
          visibility: 'PUBLIC',
          body: "Hi Amara — I'm sorry your suitcase is delayed. I've confirmed the carrier delay and I'm arranging a priority solution now. I'll follow up within the hour with the exact plan.",
          createdAt: hoursAgo(18),
        },
      ],
    },
    {
      number: 1025,
      customerEmail: 'daniel.brooks@example.com',
      orderNumber: 'ORD-1021',
      assigneeEmail: 'priya@northstar.example',
      subject: 'Refund for the Alpine Shell I returned',
      description:
        'I returned the Alpine Shell jacket last week because the shoulders were too narrow. The return portal says it was received. When will the $168 refund reach my card?',
      status: 'WAITING_FOR_APPROVAL',
      priority: 'HIGH',
      category: 'REFUND_REQUEST',
      channel: 'EMAIL',
      createdAt: daysAgo(2),
      firstResponseAt: daysAgo(2),
      slaDueAt: hoursAgo(-10),
      sentiment: 'NEUTRAL',
      aiSummary:
        'Return RMA-4482 was received at the warehouse two days ago and passed inspection. Refunds above $100 require manager approval under the returns policy. A $168.00 refund to the original payment method is proposed.',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'I returned the Alpine Shell jacket last week because the shoulders were too narrow. The return portal says it was received. When will the $168 refund reach my card?',
          createdAt: daysAgo(2),
        },
        {
          authorType: 'AI',
          visibility: 'INTERNAL',
          body: 'Investigation summary: return received and inspection passed. Refund amount $168.00 exceeds the $100 manager-approval threshold in the Returns & Refunds Policy §4. No refund has been issued yet. Human approval requested.',
          createdAt: hoursAgo(30),
        },
        {
          authorType: 'USER',
          authorEmail: 'priya@northstar.example',
          visibility: 'PUBLIC',
          body: 'Thanks for the note, Daniel. I can see your return was received and inspected. I’m completing the refund review and will confirm the payment timeline as soon as it is approved.',
          createdAt: hoursAgo(28),
        },
      ],
    },
    {
      number: 1026,
      customerEmail: 'mei.lin@example.com',
      orderNumber: 'ORD-1019',
      assigneeEmail: 'priya@northstar.example',
      subject: 'Wrong color organizer received',
      description:
        'I ordered two Field Notes Organizers in moss green but received black. My client order is due Monday. Can you send the correct color?',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      category: 'OTHER',
      channel: 'EMAIL',
      createdAt: hoursAgo(6),
      firstResponseAt: hoursAgo(5),
      slaDueAt: hoursAgo(-18),
      sentiment: 'FRUSTRATED',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'I ordered two Field Notes Organizers in moss green but received black. My client order is due Monday. Can you send the correct color?',
          createdAt: hoursAgo(6),
        },
        {
          authorType: 'USER',
          authorEmail: 'priya@northstar.example',
          visibility: 'INTERNAL',
          body: 'Warehouse pick list shows moss green but the pack photo shows black. Checking whether the moss run was substituted before offering a replacement.',
          createdAt: hoursAgo(5),
        },
      ],
    },
    {
      number: 1027,
      customerEmail: 'hana.sato@example.com',
      orderNumber: 'ORD-1022',
      assigneeEmail: 'jonah@northstar.example',
      subject: 'Can I change the shipping address?',
      description:
        'I just ordered a Trail Flask but I am moving tomorrow. Can you change the delivery address to my new apartment in Capitol Hill?',
      status: 'OPEN',
      priority: 'MEDIUM',
      category: 'DELIVERY_ISSUE',
      channel: 'WEB',
      createdAt: hoursAgo(2),
      slaDueAt: hoursAgo(-22),
      sentiment: 'NEUTRAL',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'I just ordered a Trail Flask but I am moving tomorrow. Can you change the delivery address to my new apartment in Capitol Hill?',
          createdAt: hoursAgo(2),
        },
      ],
    },
    {
      number: 1028,
      customerEmail: 'noah.williams@example.com',
      orderNumber: 'ORD-1023',
      assigneeEmail: 'jonah@northstar.example',
      subject: 'Trail Flask lid leaks',
      description:
        'The lid on my Trail Flask leaks when it is on its side in my bag. Is this covered under warranty?',
      status: 'RESOLVED',
      priority: 'LOW',
      category: 'PRODUCT_QUESTION',
      channel: 'CHAT',
      createdAt: daysAgo(3),
      firstResponseAt: daysAgo(3),
      resolvedAt: daysAgo(3),
      slaDueAt: daysAgo(2),
      sentiment: 'NEUTRAL',
      aiSummary:
        'Product is within the 12-month warranty period. Warranty policy covers lid seal defects. A replacement lid was shipped at no cost and the customer confirmed the resolution.',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'The lid on my Trail Flask leaks when it is on its side in my bag. Is this covered under warranty?',
          createdAt: daysAgo(3),
        },
        {
          authorType: 'AI',
          visibility: 'INTERNAL',
          body: 'Product Care & Warranty Policy §2 covers lid seal defects for 12 months. Order ORD-1023 was placed 11 days ago. Replacement lid approved under non-monetary warranty policy; no human approval required.',
          createdAt: daysAgo(3),
        },
        {
          authorType: 'USER',
          authorEmail: 'jonah@northstar.example',
          visibility: 'PUBLIC',
          body: "That's not the experience we want with a Trail Flask. Your lid is covered under our 12-month warranty, and I've arranged a replacement lid at no cost. You should receive tracking within one business day.",
          createdAt: daysAgo(3),
        },
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'Replacement arrived already — thank you!',
          createdAt: hoursAgo(30),
        },
      ],
    },
    {
      number: 1029,
      customerEmail: 'lucas.ferreira@example.com',
      orderNumber: 'ORD-1020',
      assigneeEmail: 'jonah@northstar.example',
      subject: 'Delivery attempt failed for ORD-1020',
      description:
        'Tracking says delivery was attempted but I was home all day. There is no access code on my building. Can you help?',
      status: 'WAITING_FOR_CUSTOMER',
      priority: 'HIGH',
      category: 'DELIVERY_ISSUE',
      channel: 'EMAIL',
      createdAt: hoursAgo(30),
      firstResponseAt: hoursAgo(28),
      slaDueAt: hoursAgo(-6),
      sentiment: 'FRUSTRATED',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'Tracking says delivery was attempted but I was home all day. There is no access code on my building. Can you help?',
          createdAt: hoursAgo(30),
        },
        {
          authorType: 'USER',
          authorEmail: 'jonah@northstar.example',
          visibility: 'PUBLIC',
          body: 'I’m sorry the driver could not reach you. I’ve asked the carrier to reattempt tomorrow. Can you confirm a safe delivery location or a buzzer code we can pass along?',
          createdAt: hoursAgo(28),
        },
      ],
    },
    {
      number: 1030,
      customerEmail: 'ines.duarte@example.com',
      orderNumber: 'ORD-1025',
      assigneeEmail: 'elias@northstar.example',
      subject: 'Invoice for ORD-1025 needs our PO number',
      description:
        'Our finance team needs the invoice for ORD-1025 reissued with purchase order DU-8841. Could you send a PDF copy to billing@duarte.example?',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      category: 'BILLING',
      channel: 'EMAIL',
      createdAt: hoursAgo(8),
      firstResponseAt: hoursAgo(7),
      slaDueAt: hoursAgo(-16),
      sentiment: 'NEUTRAL',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'Our finance team needs the invoice for ORD-1025 reissued with purchase order DU-8841. Could you send a PDF copy to billing@duarte.example?',
          createdAt: hoursAgo(8),
        },
        {
          authorType: 'USER',
          authorEmail: 'elias@northstar.example',
          visibility: 'INTERNAL',
          body: 'Invoice needs PO field before sending. Finance workspace update requested; do not promise a delivery time until reissued.',
          createdAt: hoursAgo(7),
        },
      ],
    },
    {
      number: 1031,
      customerEmail: 'ravi.menon@example.com',
      orderNumber: 'ORD-1026',
      subject: 'Return window for the Meridian Weekender',
      description:
        'I received the Meridian Weekender yesterday. It is lovely but slightly larger than I expected. What is the return window and do I pay return shipping?',
      status: 'OPEN',
      priority: 'LOW',
      category: 'RETURN_REQUEST',
      channel: 'EMAIL',
      createdAt: hoursAgo(3),
      slaDueAt: hoursAgo(-21),
      sentiment: 'POSITIVE',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'I received the Meridian Weekender yesterday. It is lovely but slightly larger than I expected. What is the return window and do I pay return shipping?',
          createdAt: hoursAgo(3),
        },
      ],
    },
    {
      number: 1032,
      customerEmail: 'amara.okafor@example.com',
      orderNumber: 'ORD-1029',
      assigneeEmail: 'priya@northstar.example',
      subject: 'Order marked delivered but nothing was received',
      description:
        'Tracking says my order ORD-1029 was delivered to the front desk yesterday, but the building has no front desk and nothing was left with my concierge. Can you investigate?',
      status: 'OPEN',
      priority: 'URGENT',
      category: 'DELIVERY_ISSUE',
      channel: 'PHONE',
      createdAt: hoursAgo(1),
      slaDueAt: hoursAgo(-3),
      sentiment: 'ANGRY',
      messages: [
        {
          authorType: 'CUSTOMER',
          visibility: 'PUBLIC',
          body: 'Tracking says my order ORD-1029 was delivered to the front desk yesterday, but the building has no front desk and nothing was left with my concierge. Can you investigate? This is the second delivery issue this week.',
          createdAt: hoursAgo(1),
        },
        {
          authorType: 'USER',
          authorEmail: 'priya@northstar.example',
          visibility: 'INTERNAL',
          body: 'Priority: confirm delivery photo and GPS with FedEx before responding. Amara is a VIP and has another open delivery ticket (1024).',
          createdAt: minutesAgo(42),
        },
      ],
    },
  ];

  function minutesAgo(minutes: number): Date {
    return new Date(now.getTime() - minutes * 60 * 1000);
  }

  const ticketByNumber = new Map<string, { id: string; customerId: string; orderId?: string }>();
  for (const seed of ticketSeeds) {
    const customer = customerByEmail.get(seed.customerEmail);
    if (!customer) throw new Error(`Unknown seed customer ${seed.customerEmail}`);
    const order = seed.orderNumber ? orderByNumber.get(seed.orderNumber) : undefined;
    const assignee = seed.assigneeEmail ? users.get(seed.assigneeEmail) : undefined;

    const ticket = await prisma.ticket.create({
      data: {
        organizationId: organization.id,
        number: seed.number,
        customerId: customer.id,
        orderId: order?.id ?? null,
        assigneeId: assignee?.id ?? null,
        createdById: maya.id,
        subject: seed.subject,
        description: seed.description,
        status: seed.status,
        priority: seed.priority,
        category: seed.category,
        channel: seed.channel,
        sentiment: seed.sentiment,
        aiSummary: seed.aiSummary,
        slaDueAt: seed.slaDueAt,
        firstResponseAt: seed.firstResponseAt ?? null,
        resolvedAt: seed.resolvedAt ?? null,
        createdAt: seed.createdAt,
        updatedAt: seed.messages.at(-1)?.createdAt ?? seed.createdAt,
        messages: {
          create: seed.messages.map((message) => ({
            organizationId: organization.id,
            authorType: message.authorType,
            authorUserId: message.authorEmail ? (users.get(message.authorEmail)?.id ?? null) : null,
            visibility: message.visibility,
            body: message.body,
            createdAt: message.createdAt,
          })),
        },
      },
    });
    ticketByNumber.set(String(seed.number), {
      id: ticket.id,
      customerId: customer.id,
      orderId: order?.id,
    });
  }

  const uploadsRoot = fileURLToPath(new URL('../../../.data/uploads/seed', import.meta.url));
  await mkdir(uploadsRoot, { recursive: true });

  const documents = [
    {
      id: randomUUID(),
      title: 'Shipping & Delivery Policy',
      description: 'Carrier SLAs, delay handling, reshipment and lost-package rules.',
      fileName: 'shipping-delivery-policy.md',
      status: 'READY' as DocumentStatus,
      chunks: [
        'Standard delivery within the contiguous United States takes three to five business days after fulfillment. Express delivery takes one to two business days. Delivery estimates are not guarantees and may be affected by carrier operations, weather, or incomplete address information.',
        'If a shipment is delayed by more than two business days past the estimated delivery date, support may offer a priority reshipment at no additional cost or a refund of shipping charges. For VIP customers, a delay of more than one business day qualifies for expedited reshipment review. Any reshipment must be approved by a manager before it is created.',
        'When a tracking scan shows a carrier exception or a failed delivery attempt, confirm the delivery address and access details before requesting a reattempt. Do not promise a new delivery date until the carrier confirms it.',
        'If tracking marks an order delivered but the customer says it was not received, request the carrier delivery photo and geolocation. Open a carrier investigation if the proof of delivery is incomplete or conflicts with the customer address. A replacement or refund requires manager approval.',
      ],
    },
    {
      id: randomUUID(),
      title: 'Returns & Refunds Policy',
      description: 'Eligibility, inspection, refund timing and approval thresholds.',
      fileName: 'returns-refunds-policy.md',
      status: 'READY' as DocumentStatus,
      chunks: [
        'Unused products may be returned within 30 days of delivery in original packaging. Defective products may be returned within 12 months under the warranty policy. Return shipping is free for defective or incorrectly shipped items; customers otherwise pay return shipping.',
        'Returns are inspected within two business days of arrival. Refunds are issued to the original payment method after inspection passes. Card refunds typically appear within five to seven business days, depending on the issuer. Store credit is available immediately if the customer requests it.',
        'Incorrect item shipments are resolved with an expedited replacement when stock is available. Support may request a photo of the item and packing slip. The incorrect item must be returned using a prepaid label if its value exceeds $50.',
        'Refunds above $100 require manager approval before execution. Reshipments for lost or delayed shipments, address changes after fulfillment, and order cancellations after processing also require approval. Never tell a customer that a refund is complete before the payment provider confirms it.',
      ],
    },
    {
      id: randomUUID(),
      title: 'Customer Response Style Guide',
      description: 'Tone, structure and escalation expectations for support replies.',
      fileName: 'customer-response-style-guide.md',
      status: 'READY' as DocumentStatus,
      chunks: [
        'Acknowledge the specific impact first, then state what has been confirmed and what happens next. Use plain language and avoid jargon. Do not repeat the customer issue at length or over-apologize. Sign with a human first name and the support team.',
        'Never invent tracking events, delivery dates, refund timing, or policy exceptions. If an investigation is incomplete, say what is being checked and when the customer will hear back. Escalate angry VIP customers or repeat delivery failures to a manager.',
      ],
    },
    {
      id: randomUUID(),
      title: 'Product Care & Warranty',
      description: 'Material care, warranty coverage and replacement parts.',
      fileName: 'product-care-warranty.md',
      status: 'PROCESSING' as DocumentStatus,
      chunks: [],
    },
  ];

  const docIds: Record<string, string> = {};
  for (const doc of documents) {
    const content = doc.chunks.join('\n\n');
    await writeFile(path.join(uploadsRoot, doc.fileName), content, 'utf8');
    const document = await prisma.knowledgeDocument.create({
      data: {
        id: doc.id,
        organizationId: organization.id,
        title: doc.title,
        description: doc.description,
        fileName: doc.fileName,
        mimeType: 'text/markdown',
        sizeBytes: Buffer.byteLength(content),
        storageKey: `seed/${doc.fileName}`,
        contentHash: createHash('sha256').update(content).digest('hex'),
        status: doc.status,
        version: 1,
        chunkCount: doc.chunks.length,
        uploadedById: maya.id,
        processedAt: doc.status === 'READY' ? daysAgo(20) : null,
        createdAt: daysAgo(20),
      },
    });
    docIds[doc.title] = document.id;

    for (const [index, chunk] of doc.chunks.entries()) {
      const embedding = `[${localHashEmbedding(chunk).join(',')}]`;
      await prisma.$executeRaw`
        INSERT INTO "DocumentChunk"
          ("id", "organizationId", "documentId", "chunkIndex", "content", "tokenCount", "metadata", "embedding", "createdAt")
        VALUES (
          ${randomUUID()},
          ${organization.id},
          ${document.id},
          ${index},
          ${chunk},
          ${chunk.split(/\s+/).length},
          ${JSON.stringify({ title: doc.title, section: index + 1 })}::jsonb,
          ${embedding}::vector,
          ${daysAgo(20)}
        )`;
    }
  }

  const run1024 = {
    id: randomUUID(),
    threadId: `ai-run:${randomUUID()}`,
  };
  const run1025 = {
    id: randomUUID(),
    threadId: `ai-run:${randomUUID()}`,
  };
  const run1028 = {
    id: randomUUID(),
    threadId: `ai-run:${randomUUID()}`,
  };
  const run1029 = {
    id: randomUUID(),
    threadId: `ai-run:${randomUUID()}`,
  };

  const ticket1024 = ticketByNumber.get('1024')!;
  const ticket1025 = ticketByNumber.get('1025')!;
  const ticket1028 = ticketByNumber.get('1028')!;
  const ticket1029 = ticketByNumber.get('1029')!;
  const ticket1032 = ticketByNumber.get('1032')!;

  const shippingDocId = docIds['Shipping & Delivery Policy']!;
  const returnsDocId = docIds['Returns & Refunds Policy']!;

  await prisma.aIRun.create({
    data: {
      id: run1024.id,
      organizationId: organization.id,
      ticketId: ticket1024.id,
      status: 'WAITING_FOR_APPROVAL' as AIRunStatus,
      currentStep: 'propose_resolution',
      threadId: run1024.threadId,
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
      startedAt: hoursAgo(19),
      input: { ticketId: ticket1024.id, trigger: 'ticket_created' },
      classification: {
        category: 'DELIVERY_ISSUE',
        priority: 'HIGH',
        confidence: 0.95,
        sentiment: 'FRUSTRATED',
        summary:
          'Delayed shipment, promised delivery missed by one day, customer has a hard deadline.',
      },
      retrieval: {
        query: 'delayed shipment priority reshipment compensation policy',
        sources: [
          {
            documentId: shippingDocId,
            title: 'Shipping & Delivery Policy',
            chunkIndex: 1,
            score: 0.91,
            excerpt:
              'If a shipment is delayed by more than two business days... or for VIP customers more than one business day...',
          },
        ],
      },
      investigation: {
        orderNumber: 'ORD-1024',
        orderStatus: 'SHIPPED',
        shipmentStatus: 'IN_TRANSIT',
        carrier: 'FedEx',
        trackingNumber: 'FX-7712-1190',
        estimatedDeliveryAt: daysAgo(1),
        latestEvent: 'Operational delay at regional hub',
        latestEventAt: hoursAgo(20),
        daysLate: 1,
      },
      proposal: {
        approvalRequired: true,
        action: 'RESHIPMENT',
        priority: 'HIGH',
        rationale:
          'VIP customer, late shipment, and a hard travel deadline. Policy permits priority reshipment review for a one-business-day delay.',
        estimatedCostCents: 24_900,
        customerMessage:
          "I've confirmed the carrier delay, Amara. Because your trip is Friday, I'm arranging a priority reshipment of the Nimbus Carry-On at no cost. I'll send tracking as soon as it is created.",
      },
      createdAt: hoursAgo(19),
    },
  });

  await prisma.aICheckpoint.createMany({
    data: [
      {
        organizationId: organization.id,
        runId: run1024.id,
        threadId: run1024.threadId,
        checkpointId: 'ckpt-1024-001',
        step: 'classify_ticket',
        state: { status: 'RUNNING', category: 'DELIVERY_ISSUE', priority: 'HIGH' },
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        runId: run1024.id,
        threadId: run1024.threadId,
        checkpointId: 'ckpt-1024-002',
        step: 'request_approval',
        state: {
          status: 'WAITING_FOR_APPROVAL',
          approvalType: 'RESHIPMENT',
          next: 'resume_on_decision',
        },
        createdAt: hoursAgo(19),
      },
    ],
  });

  await prisma.aIRun.create({
    data: {
      id: run1025.id,
      organizationId: organization.id,
      ticketId: ticket1025.id,
      status: 'WAITING_FOR_APPROVAL' as AIRunStatus,
      currentStep: 'propose_resolution',
      threadId: run1025.threadId,
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
      startedAt: hoursAgo(30),
      input: { ticketId: ticket1025.id, trigger: 'manual' },
      classification: {
        category: 'REFUND_REQUEST',
        priority: 'HIGH',
        confidence: 0.93,
        sentiment: 'NEUTRAL',
        summary: 'Returned item received and inspected; refund above approval threshold.',
      },
      retrieval: {
        query: 'refund approval threshold returned item timing',
        sources: [
          {
            documentId: returnsDocId,
            title: 'Returns & Refunds Policy',
            chunkIndex: 3,
            score: 0.94,
            excerpt: 'Refunds above $100 require manager approval before execution.',
          },
        ],
      },
      investigation: {
        orderNumber: 'ORD-1021',
        orderStatus: 'DELIVERED',
        returnStatus: 'RECEIVED',
        inspectionPassed: true,
        refundAmountCents: 16_800,
        previousRefunds: 0,
      },
      proposal: {
        approvalRequired: true,
        action: 'REFUND',
        amountCents: 16_800,
        rationale: 'Return received and passed inspection. Amount exceeds $100 threshold.',
        customerMessage:
          'Your return has passed inspection. I’m completing the refund review now and will confirm as soon as the refund is issued.',
      },
      createdAt: hoursAgo(30),
    },
  });

  await prisma.aIRun.create({
    data: {
      id: run1028.id,
      organizationId: organization.id,
      ticketId: ticket1028.id,
      status: 'COMPLETED' as AIRunStatus,
      currentStep: 'update_ticket',
      threadId: run1028.threadId,
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
      startedAt: daysAgo(3),
      completedAt: daysAgo(3),
      input: { ticketId: ticket1028.id, trigger: 'manual' },
      classification: {
        category: 'PRODUCT_QUESTION',
        priority: 'LOW',
        confidence: 0.9,
        sentiment: 'NEUTRAL',
        summary: 'Warranty question about a leaking lid.',
      },
      investigation: {
        orderNumber: 'ORD-1023',
        product: 'Trail Flask 750ml',
        withinWarranty: true,
        warrantyMonths: 12,
        ageDays: 11,
      },
      output: {
        action: 'WARRANTY_REPLACEMENT',
        approvalRequired: false,
        customerMessage:
          'Your lid is covered under our 12-month warranty. I’ve arranged a replacement lid at no cost.',
      },
      createdAt: daysAgo(3),
    },
  });

  await prisma.aIRun.create({
    data: {
      id: run1029.id,
      organizationId: organization.id,
      ticketId: ticket1029.id,
      status: 'FAILED' as AIRunStatus,
      currentStep: 'investigate_order',
      threadId: run1029.threadId,
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
      startedAt: daysAgo(1),
      completedAt: daysAgo(1),
      error: 'Inference provider request timed out after 60000ms. Job retry exhausted.',
      input: { ticketId: ticket1029.id, trigger: 'ticket_created' },
      classification: {
        category: 'DELIVERY_ISSUE',
        priority: 'HIGH',
        confidence: 0.88,
        sentiment: 'FRUSTRATED',
      },
      createdAt: daysAgo(1),
    },
  });

  await prisma.toolExecution.createMany({
    data: [
      {
        organizationId: organization.id,
        runId: run1024.id,
        toolName: 'get_order_details',
        arguments: { orderNumber: 'ORD-1024' },
        result: { orderNumber: 'ORD-1024', status: 'SHIPPED', totalCents: 24_900 },
        status: 'EXECUTED',
        startedAt: hoursAgo(19),
        completedAt: hoursAgo(19),
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        runId: run1024.id,
        toolName: 'get_shipment_status',
        arguments: { orderNumber: 'ORD-1024' },
        result: {
          status: 'IN_TRANSIT',
          carrier: 'FedEx',
          daysLate: 1,
          latestEvent: 'Operational delay at regional hub',
        },
        status: 'EXECUTED',
        startedAt: hoursAgo(19),
        completedAt: hoursAgo(19),
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        runId: run1024.id,
        toolName: 'search_knowledge_base',
        arguments: { query: 'delayed shipment reshipment policy' },
        result: { matches: 2 },
        status: 'EXECUTED',
        startedAt: hoursAgo(19),
        completedAt: hoursAgo(19),
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        runId: run1025.id,
        toolName: 'get_order_details',
        arguments: { orderNumber: 'ORD-1021' },
        result: { orderNumber: 'ORD-1021', status: 'DELIVERED', totalCents: 16_800 },
        status: 'EXECUTED',
        startedAt: hoursAgo(30),
        completedAt: hoursAgo(30),
        createdAt: hoursAgo(30),
      },
    ],
  });

  const approvalReshipId = randomUUID();
  const approvalRefundId = randomUUID();

  await prisma.approval.createMany({
    data: [
      {
        id: approvalReshipId,
        organizationId: organization.id,
        ticketId: ticket1024.id,
        runId: run1024.id,
        type: 'RESHIPMENT' as ApprovalType,
        status: 'PENDING' as ApprovalStatus,
        risk: 'HIGH',
        title: 'Priority reshipment for ORD-1024',
        description:
          'Reship the Nimbus Carry-On 20" to Amara Okafor with priority overnight delivery at no charge.',
        proposedAction: {
          orderNumber: 'ORD-1024',
          orderId: ticket1024.orderId,
          customer: 'Amara Okafor',
          sku: 'NS-LUG-020',
          item: 'Nimbus Carry-On 20"',
          quantity: 1,
          carrier: 'FedEx',
          service: 'Priority Overnight',
          costToBusinessCents: 24_900,
          customerChargeCents: 0,
        },
        evidence: [
          {
            type: 'policy',
            title: 'Shipping & Delivery Policy',
            documentId: shippingDocId,
            chunkIndex: 1,
            excerpt:
              'For VIP customers, a delay of more than one business day qualifies for expedited reshipment review.',
          },
          {
            type: 'shipment',
            title: 'Latest carrier scan',
            text: 'Operational delay at FedEx regional hub, Sacramento, CA — 20 hours ago.',
          },
          {
            type: 'customer',
            title: 'VIP profile',
            text: 'Amara Okafor is a VIP customer with 3 delivered orders and a hard travel deadline on Friday.',
          },
        ],
        requestedAt: hoursAgo(19),
        expiresAt: hoursAgo(-48),
        idempotencyKey: 'seed-approval-reship-1024',
        version: 1,
      },
      {
        id: approvalRefundId,
        organizationId: organization.id,
        ticketId: ticket1025.id,
        runId: run1025.id,
        type: 'REFUND' as ApprovalType,
        status: 'PENDING' as ApprovalStatus,
        risk: 'HIGH',
        title: 'Refund $168.00 for ORD-1021',
        description:
          'Refund the Alpine Shell Jacket to the original Visa ending 4242 after a passed return inspection.',
        proposedAction: {
          orderNumber: 'ORD-1021',
          orderId: ticket1025.orderId,
          customer: 'Daniel Brooks',
          amountCents: 16_800,
          currency: 'USD',
          paymentMethod: 'Visa ending 4242',
          reason: 'Return accepted and inspected',
        },
        evidence: [
          {
            type: 'policy',
            title: 'Returns & Refunds Policy',
            documentId: returnsDocId,
            chunkIndex: 3,
            excerpt: 'Refunds above $100 require manager approval before execution.',
          },
          {
            type: 'return',
            title: 'Return RMA-4482',
            text: 'Received 2 days ago. Inspection passed. Condition: unused with tags.',
          },
        ],
        requestedAt: hoursAgo(30),
        expiresAt: hoursAgo(-48),
        idempotencyKey: 'seed-approval-refund-1025',
        version: 1,
      },
      {
        organizationId: organization.id,
        ticketId: ticket1028.id,
        runId: run1028.id,
        type: 'RESHIPMENT' as ApprovalType,
        status: 'EXECUTED' as ApprovalStatus,
        risk: 'LOW',
        title: 'Warranty replacement lid for ORD-1023',
        description: 'Ship a replacement Trail Flask lid at no cost under the 12-month warranty.',
        proposedAction: {
          orderNumber: 'ORD-1023',
          sku: 'NS-OUT-750-LID',
          quantity: 1,
          customerChargeCents: 0,
        },
        evidence: [
          {
            type: 'policy',
            title: 'Product Care & Warranty',
            text: 'Lid seal defects are covered for 12 months.',
          },
        ],
        requestedById: priya.id,
        decidedById: elias.id,
        decisionNote: 'Approved under warranty. Low-cost replacement.',
        requestedAt: daysAgo(3),
        decidedAt: daysAgo(3),
        executedAt: daysAgo(3),
        executionResult: {
          replacementOrder: 'RPL-8841',
          carrier: 'USPS',
          trackingNumber: '9400-1102-9911',
        },
        idempotencyKey: 'seed-approval-warranty-1028',
        version: 1,
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        organizationId: organization.id,
        actorType: AuditActorType.SYSTEM,
        action: 'ticket.created',
        entityType: 'Ticket',
        entityId: ticket1024.id,
        metadata: {
          ticketNumber: 1024,
          customer: 'Amara Okafor',
          orderNumber: 'ORD-1024',
          channel: 'EMAIL',
        },
        createdAt: hoursAgo(20),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.AI,
        actorUserId: null,
        action: 'ai.run.started',
        entityType: 'AIRun',
        entityId: run1024.id,
        metadata: {
          model: 'nvidia/nemotron-3-ultra-550b-a55b',
          trigger: 'ticket_created',
        },
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.AI,
        action: 'ai.tool.executed',
        entityType: 'AIRun',
        entityId: run1024.id,
        metadata: { tool: 'get_shipment_status', outcome: 'success' },
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.AI,
        action: 'approval.requested',
        entityType: 'Approval',
        entityId: approvalReshipId,
        metadata: {
          type: 'RESHIPMENT',
          ticketNumber: 1024,
          risk: 'HIGH',
          policySource: 'Shipping & Delivery Policy',
        },
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.AI,
        action: 'approval.requested',
        entityType: 'Approval',
        entityId: approvalRefundId,
        metadata: {
          type: 'REFUND',
          ticketNumber: 1025,
          amountCents: 16_800,
          risk: 'HIGH',
        },
        createdAt: hoursAgo(30),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.USER,
        actorUserId: priya.id,
        action: 'ticket.assigned',
        entityType: 'Ticket',
        entityId: ticket1032.id,
        metadata: { assignee: 'Priya Raman', previous: null },
        createdAt: hoursAgo(1),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.USER,
        actorUserId: elias.id,
        action: 'approval.approved',
        entityType: 'Approval',
        entityId: 'seed-approval-warranty-1028',
        metadata: { type: 'RESHIPMENT', ticketNumber: 1028 },
        createdAt: daysAgo(3),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.SYSTEM,
        action: 'approval.executed',
        entityType: 'Approval',
        entityId: 'seed-approval-warranty-1028',
        metadata: { externalReference: 'RPL-8841' },
        createdAt: daysAgo(3),
      },
      {
        organizationId: organization.id,
        actorType: AuditActorType.SYSTEM,
        action: 'knowledge.document.indexed',
        entityType: 'KnowledgeDocument',
        entityId: shippingDocId,
        metadata: { title: 'Shipping & Delivery Policy', chunks: 4 },
        createdAt: daysAgo(20),
      },
    ],
  });

  await prisma.notification.createMany({
    data: [
      {
        organizationId: organization.id,
        userId: maya.id,
        type: NotificationType.APPROVAL_REQUESTED,
        title: 'Priority reshipment needs approval',
        body: 'Ticket #1024 · ORD-1024 · $0 customer charge. High-value VIP delivery delay.',
        entityType: 'Approval',
        entityId: approvalReshipId,
        createdAt: hoursAgo(19),
      },
      {
        organizationId: organization.id,
        userId: maya.id,
        type: NotificationType.APPROVAL_REQUESTED,
        title: 'Refund of $168.00 needs approval',
        body: 'Ticket #1025 · ORD-1021 · Return inspection passed.',
        entityType: 'Approval',
        entityId: approvalRefundId,
        createdAt: hoursAgo(30),
      },
      {
        organizationId: organization.id,
        userId: maya.id,
        type: NotificationType.AI_RUN_FAILED,
        title: 'Investigation failed for ticket #1029',
        body: 'The provider request timed out after 60 seconds. Retry from the AI execution center.',
        entityType: 'AIRun',
        entityId: run1029.id,
        createdAt: daysAgo(1),
        readAt: hoursAgo(22),
      },
      {
        organizationId: organization.id,
        userId: maya.id,
        type: NotificationType.AI_RUN_COMPLETED,
        title: 'Warranty investigation completed',
        body: 'Ticket #1028 was resolved with a no-cost replacement lid.',
        entityType: 'AIRun',
        entityId: run1028.id,
        createdAt: daysAgo(3),
        readAt: daysAgo(2),
      },
    ],
  });

  const integrations = [
    {
      provider: IntegrationProvider.SHOPIFY,
      name: 'Northstar Shopify',
      status: IntegrationStatus.CONNECTED,
      config: {
        shopDomain: 'northstar-supply.myshopify.com',
        syncCustomers: true,
        syncOrders: true,
        webhookVersion: '2026-10',
      },
      scopes: ['read_orders', 'read_customers', 'write_fulfillments'],
      connectedById: elias.id,
      lastSyncedAt: hoursAgo(1),
    },
    {
      provider: IntegrationProvider.SLACK,
      name: 'Support operations',
      status: IntegrationStatus.CONNECTED,
      config: { workspace: 'Northstar HQ', channel: '#support-operations' },
      scopes: ['chat:write', 'channels:read'],
      connectedById: maya.id,
      lastSyncedAt: hoursAgo(2),
    },
    {
      provider: IntegrationProvider.WEBHOOK,
      name: 'Ops status webhook',
      status: IntegrationStatus.CONNECTED,
      config: { endpoint: 'https://hooks.example.com/northstar/ops', events: ['approval.*'] },
      scopes: ['events:read'],
      connectedById: elias.id,
      lastSyncedAt: hoursAgo(5),
    },
    {
      provider: IntegrationProvider.ZENDESK,
      name: 'Legacy helpdesk',
      status: IntegrationStatus.DISCONNECTED,
      config: { subdomain: 'northstar-legacy' },
      scopes: [],
      connectedById: null,
      lastSyncedAt: null,
    },
  ];

  for (const integration of integrations) {
    await prisma.integration.create({
      data: {
        organizationId: organization.id,
        ...integration,
      },
    });
  }

  console.info('Seed complete.');
  console.info(`Organization: Northstar Supply Co. (${organization.id})`);
  console.info(`Demo login: demo@virtuaops.ai / ${DEMO_PASSWORD}`);
  console.info(
    `Tickets: ${ticketSeeds.length} · Orders: ${orderSeeds.length} · Policies: ${documents.length}`,
  );
  console.info(`AI statuses represented: ${AI_RUN_STATUSES.join(', ')}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
