import { Prisma } from '@virtuaops/database';
import { normalizeMoney } from '@virtuaops/shared';

/**
 * Recursively converts Prisma Decimal values into canonical money strings so
 * every API response speaks the same decimal-string contract as the UI. Dates,
 * buffers and plain JSON values are returned untouched.
 */
export function serializeDecimals<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value)) return value;
  if (Prisma.Decimal.isDecimal(value)) {
    return normalizeMoney(value.toFixed(2)) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => serializeDecimals(entry)) as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] = serializeDecimals(entry);
  }
  return result as T;
}
