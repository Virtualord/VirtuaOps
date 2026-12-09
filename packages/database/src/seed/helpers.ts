import { createHash } from 'node:crypto';
import {
  calculateInclusiveGst,
  DEMO_GSTIN_PREFIX,
  DEMO_PAYMENT_REFERENCE_PREFIX,
  DEMO_TRACKING_REFERENCE_PREFIX,
  inclusiveTotal,
  type GstBreakdown,
} from '@virtuaops/shared';

export const seedNow = new Date();

export const minutesAgo = (minutes: number): Date =>
  new Date(seedNow.getTime() - minutes * 60 * 1_000);

export const hoursAgo = (hours: number): Date =>
  new Date(seedNow.getTime() - hours * 60 * 60 * 1_000);

export const daysAgo = (days: number): Date =>
  new Date(seedNow.getTime() - days * 24 * 60 * 60 * 1_000);

export const demoGstin = (slug: string): string =>
  `${DEMO_GSTIN_PREFIX}${slug.replaceAll('-', '').toUpperCase().slice(0, 12)}`;

export const demoPaymentReference = (orgPrefix: string, sequence: number): string =>
  `${DEMO_PAYMENT_REFERENCE_PREFIX}${orgPrefix}-PAY-${String(sequence).padStart(4, '0')}`;

export const demoTrackingReference = (orgPrefix: string, sequence: number): string =>
  `${DEMO_TRACKING_REFERENCE_PREFIX}${orgPrefix}-${String(sequence).padStart(5, '0')}`;

export const contentHash = (content: string): string =>
  createHash('sha256').update(content).digest('hex');

export function orderTotal(items: Array<{ price: string; quantity: number }>): string {
  return inclusiveTotal(items.map((item) => ({ unitPrice: item.price, quantity: item.quantity })));
}

export function gstForOrder(input: {
  items: Array<{ price: string; quantity: number; gstRate: string }>;
  sellerState: string;
  placeOfSupply: string;
}): GstBreakdown {
  return calculateInclusiveGst(
    input.items.map((item) => ({
      unitPrice: item.price,
      quantity: item.quantity,
      gstRate: item.gstRate,
    })),
    input.sellerState,
    input.placeOfSupply,
  );
}
