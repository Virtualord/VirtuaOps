import { describe, expect, it } from 'vitest';
import { Prisma } from '@virtuaops/database';
import { serializeDecimals } from './serialize';

describe('serializeDecimals', () => {
  it('converts Decimal values to canonical two-place money strings', () => {
    expect(serializeDecimals(new Prisma.Decimal('1299.1'))).toBe('1299.10');
    expect(serializeDecimals(new Prisma.Decimal('0'))).toBe('0.00');
    expect(serializeDecimals(new Prisma.Decimal('4990.00'))).toBe('4990.00');
  });

  it('walks nested objects and arrays without touching dates or buffers', () => {
    const createdAt = new Date('2026-12-09T00:00:00.000Z');
    const buffer = Buffer.from('demo');
    const serialized = serializeDecimals({
      order: {
        total: new Prisma.Decimal('13798.00'),
        currency: 'INR',
        createdAt,
        attachment: buffer,
      },
      payments: [
        { amount: new Prisma.Decimal('13798.00'), refundedAmount: null },
        { amount: new Prisma.Decimal('269.5'), refundedAmount: new Prisma.Decimal('269.5') },
      ],
    });

    expect(serialized).toEqual({
      order: {
        total: '13798.00',
        currency: 'INR',
        createdAt,
        attachment: buffer,
      },
      payments: [
        { amount: '13798.00', refundedAmount: null },
        { amount: '269.50', refundedAmount: '269.50' },
      ],
    });
    expect(serialized.order.createdAt).toBe(createdAt);
    expect(serialized.order.attachment).toBe(buffer);
  });

  it('leaves primitives untouched', () => {
    expect(serializeDecimals(null)).toBeNull();
    expect(serializeDecimals('1299.00')).toBe('1299.00');
    expect(serializeDecimals(42)).toBe(42);
    expect(serializeDecimals(false)).toBe(false);
  });
});
