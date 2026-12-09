import { describe, expect, it } from 'vitest';
import { calculateInclusiveGst } from '../gst';
import {
  addMoney,
  formatCurrency,
  formatDateTime,
  formatINR,
  formatIndianNumber,
  formatIndianPhone,
  formatIndianScale,
  formatTime,
  isValidIndianPhone,
  isValidIndianPinCode,
  isValidMoney,
  multiplyMoney,
  normalizeMoney,
  sumMoney,
} from './index';
import { formatIndianDate } from './dates';

describe('INR currency formatting', () => {
  it('uses Indian digit grouping and two decimals', () => {
    expect(formatINR(499)).toBe('₹499.00');
    expect(formatINR('1299')).toBe('₹1,299.00');
    expect(formatINR(123_456)).toBe('₹1,23,456.00');
    expect(formatINR(1_234_567)).toBe('₹12,34,567.00');
  });

  it('formats other currencies without losing INR defaults', () => {
    expect(formatCurrency('1299')).toBe('₹1,299.00');
  });

  it('performs exact decimal arithmetic', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(sumMoney(['499.00', '799.50', '1299.25'])).toBe('2597.75');
    expect(multiplyMoney('1499.00', 3)).toBe('4497.00');
    expect(normalizeMoney(1299)).toBe('1299.00');
  });

  it('validates monetary input without float coercion', () => {
    expect(isValidMoney('1299.99')).toBe(true);
    expect(isValidMoney('1299.999')).toBe(false);
    expect(isValidMoney('₹1,299')).toBe(false);
    expect(isValidMoney(Number.NaN)).toBe(false);
  });

  it('explains Indian short-scale analytics values', () => {
    expect(formatIndianScale(1_245_890)).toBe('12.46 lakh');
    expect(formatIndianScale(12_345_678)).toBe('1.23 crore');
  });
});

describe('GST demo calculations', () => {
  it('derives tax from GST-inclusive prices and splits intra-state supply', () => {
    const result = calculateInclusiveGst(
      [{ unitPrice: '1499.00', quantity: 1, gstRate: '12' }],
      'Madhya Pradesh',
      'Madhya Pradesh',
    );
    expect(result.totalAmount).toBe('1499.00');
    expect(result.totalTax).toBe('160.61');
    expect(result.cgst).toBe('80.31');
    expect(result.sgst).toBe('80.30');
    expect(result.igst).toBe('0.00');
    expect(result.intraState).toBe(true);
  });

  it('uses IGST for inter-state supply', () => {
    const result = calculateInclusiveGst(
      [{ unitPrice: '599.00', quantity: 2, gstRate: '5' }],
      'Madhya Pradesh',
      'Karnataka',
    );
    expect(result.totalAmount).toBe('1198.00');
    expect(result.igst).toBe(result.totalTax);
    expect(result.cgst).toBe('0.00');
    expect(result.sgst).toBe('0.00');
    expect(result.intraState).toBe(false);
  });
});

describe('Indian numbers', () => {
  it('groups digits in the Indian system', () => {
    expect(formatIndianNumber(1_000)).toBe('1,000');
    expect(formatIndianNumber(10_000)).toBe('10,000');
    expect(formatIndianNumber(100_000)).toBe('1,00,000');
    expect(formatIndianNumber(10_000_000)).toBe('1,00,00,000');
  });
});

describe('Asia/Kolkata dates', () => {
  const instant = '2026-12-08T20:00:00.000Z';

  it('renders dates in the organization timezone, not the host timezone', () => {
    expect(formatIndianDate(instant, 'Asia/Kolkata')).toBe('09 Dec 2026');
    expect(formatIndianDate(instant, 'UTC')).toBe('08 Dec 2026');
  });

  it('uses 24-hour time by default', () => {
    expect(formatTime('2026-12-08T10:05:00.000Z', 'Asia/Kolkata')).toBe('15:35');
    expect(formatDateTime('2026-12-08T10:05:00.000Z', 'Asia/Kolkata')).toBe('08 Dec 2026, 15:35');
  });
});

describe('Indian phone numbers', () => {
  it('normalizes and formats valid mobile numbers', () => {
    expect(formatIndianPhone('+91 98765 43210')).toBe('+91 98765 43210');
    expect(formatIndianPhone('09876543210')).toBe('+91 98765 43210');
    expect(isValidIndianPhone('9876543210')).toBe(true);
    expect(isValidIndianPhone('5876543210')).toBe(false);
  });
});

describe('Indian addresses', () => {
  it('validates six-digit PIN codes', () => {
    expect(isValidIndianPinCode('462016')).toBe(true);
    expect(isValidIndianPinCode('46201')).toBe(false);
    expect(isValidIndianPinCode('012345')).toBe(false);
  });
});
