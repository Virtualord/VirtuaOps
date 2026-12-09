import { describe, expect, it } from 'vitest';
import { chunkDocument } from './chunk';
import { createEmbeddingProvider } from './embedding';
import { MockAIProvider } from './providers/mock';
import { triageResultSchema, type TriageContext } from './triage';

const baseContext: TriageContext = {
  organization: { name: 'Narmada Home & Living', approvalThreshold: '5000.00', currency: 'INR' },
  ticket: {
    number: 1006,
    subject: "My order NAR-1093 hasn't arrived",
    description: 'The side tables were supposed to arrive yesterday and tracking has not moved.',
    category: 'DELIVERY_ISSUE',
    priority: 'HIGH',
    createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
    messages: [
      {
        authorType: 'CUSTOMER',
        body: 'We open the homestay this weekend and really need the tables. This is unacceptable.',
        createdAt: new Date('2026-12-05T10:00:00Z').toISOString(),
      },
    ],
  },
  customer: {
    name: 'Meenal Bansal',
    email: 'meenal.bansal@example.com',
    status: 'VIP',
    tags: ['high-value'],
  },
  order: {
    orderNumber: 'NAR-1093',
    status: 'SHIPPED',
    total: '13798.00',
    currency: 'INR',
    placedAt: new Date('2026-12-01T10:00:00Z').toISOString(),
    items: [
      { name: 'Mango Wood Side Table', sku: 'NAR-TABL-03', quantity: 2, unitPrice: '6899.00' },
    ],
    shippingAddress: { city: 'Bhopal', state: 'Madhya Pradesh', pinCode: '462013', country: 'IN' },
    notes: null,
  },
  shipment: {
    carrier: 'Blue Dart',
    trackingNumber: 'DEMO-TRACK-NAR-00003',
    status: 'IN_TRANSIT',
    estimatedDeliveryAt: new Date('2026-12-04T10:00:00Z').toISOString(),
    lastLocation: 'Nashik, Maharashtra',
    latestEvents: [
      {
        at: new Date('2026-12-05T08:00:00Z').toISOString(),
        label: 'Operational delay',
        location: 'Nashik, Maharashtra',
        status: 'FAILED',
      },
    ],
  },
  knowledge: [
    {
      title: 'Shipping & Delivery Policy',
      chunkIndex: 1,
      excerpt:
        'For VIP customers, a delay of more than one business day qualifies for expedited reshipment review.',
      score: 0.91,
    },
  ],
};

describe('mock triage provider', () => {
  it('recommends an approval-gated reshipment for a delayed VIP delivery', async () => {
    const provider = new MockAIProvider();
    const result = await provider.generateObject({
      task: 'ticket_triage',
      system: 'system',
      prompt: 'prompt',
      schema: triageResultSchema,
      context: baseContext,
    });

    expect(result.data.recommendation.action).toBe('RESHIPMENT');
    expect(result.data.recommendation.approvalRequired).toBe(true);
    expect(result.data.classification.sentiment).toBe('ANGRY');
    expect(result.data.citations[0]?.title).toBe('Shipping & Delivery Policy');
  });

  it('recommends an approval-gated refund above the threshold', async () => {
    const provider = new MockAIProvider();
    const result = await provider.generateObject({
      task: 'ticket_triage',
      system: 'system',
      prompt: 'prompt',
      schema: triageResultSchema,
      context: {
        ...baseContext,
        ticket: {
          ...baseContext.ticket,
          category: 'REFUND_REQUEST',
          subject: 'Refund for returned cushion covers',
          description: 'My return was received. Where is my refund?',
        },
        shipment: null,
      },
    });

    expect(result.data.recommendation.action).toBe('REFUND');
    expect(result.data.recommendation.amount).toBe('13798.00');
    expect(result.data.recommendation.approvalRequired).toBe(true);
  });

  it('answers informational product questions without an approval', async () => {
    const provider = new MockAIProvider();
    const result = await provider.generateObject({
      task: 'ticket_triage',
      system: 'system',
      prompt: 'prompt',
      schema: triageResultSchema,
      context: {
        ...baseContext,
        ticket: {
          ...baseContext.ticket,
          category: 'PRODUCT_QUESTION',
          subject: 'What material is the shell?',
          description: 'Is the Alpine shell breathable?',
        },
        order: null,
        shipment: null,
      },
    });

    expect(result.data.recommendation.action).toBe('SEND_RESPONSE');
    expect(result.data.recommendation.approvalRequired).toBe(false);
  });
});

describe('document chunking', () => {
  it('keeps heading context and respects the size ceiling', () => {
    const text = `# Returns\n\n${'Unused products may be returned within 7 days. '.repeat(20)}\n\n## Refunds\n\nRefunds above ₹5,000 require manager approval.`;
    const chunks = chunkDocument(text, { maxChars: 400 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.content.length <= 700)).toBe(true);
    expect(chunks.some((chunk) => chunk.heading === 'Refunds')).toBe(true);
  });

  it('returns no chunks for whitespace', () => {
    expect(chunkDocument('   \n\n ')).toEqual([]);
  });
});

describe('local embeddings', () => {
  it('produces normalised deterministic vectors', async () => {
    const provider = createEmbeddingProvider({
      provider: 'local-hash',
      model: 'local-hash-v1',
      dimensions: 64,
      batchSize: 8,
    });
    const [first, second] = await provider.embedDocuments([
      'delivery delay policy',
      'delivery delay policy',
    ]);
    expect(first).toHaveLength(64);
    expect(first).toEqual(second);
    const magnitude = Math.sqrt((first ?? []).reduce((total, value) => total + value * value, 0));
    expect(magnitude).toBeCloseTo(1, 3);
  });
});
