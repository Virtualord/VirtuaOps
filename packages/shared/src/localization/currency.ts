import { DEFAULT_CURRENCY, DEFAULT_LOCALE } from './config';

export type MoneyInput = number | string;

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Formats a rupee amount using Indian digit grouping.
 *
 * The argument is a major unit (₹1,299.00), not paise/cents. Decimal strings
 * from the API are accepted so values never pass through binary floating point
 * when they come from PostgreSQL `numeric` columns.
 */
export const formatINR = (amount: number | string): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
};

export function formatCurrency(
  amount: MoneyInput,
  currency = DEFAULT_CURRENCY,
  locale = DEFAULT_LOCALE,
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function parsePaise(amount: MoneyInput): bigint {
  const raw =
    typeof amount === 'number'
      ? Number.isFinite(amount)
        ? amount.toFixed(2)
        : Number.NaN.toString()
      : amount.trim();

  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  if (!MONEY_PATTERN.test(unsigned)) {
    throw new TypeError(`Invalid money amount: ${String(amount)}`);
  }
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const paise = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return negative ? -paise : paise;
}

function paiseToMoney(paise: bigint): string {
  const negative = paise < 0n;
  const absolute = negative ? -paise : paise;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`;
}

/** Validates and returns a canonical two-decimal amount string. */
export function normalizeMoney(amount: MoneyInput): string {
  return paiseToMoney(parsePaise(amount));
}

/** Exact minor-unit (paise) representation for integer-safe calculations. */
export function moneyToMinor(amount: MoneyInput): bigint {
  return parsePaise(amount);
}

export function minorToMoney(minor: bigint): string {
  return paiseToMoney(minor);
}

export function isValidMoney(amount: unknown): amount is MoneyInput {
  if (typeof amount !== 'string' && typeof amount !== 'number') return false;
  try {
    parsePaise(amount);
    return true;
  } catch {
    return false;
  }
}

export function addMoney(...amounts: MoneyInput[]): string {
  return paiseToMoney(amounts.reduce((total, amount) => total + parsePaise(amount), 0n));
}

export function subtractMoney(minuend: MoneyInput, subtrahend: MoneyInput): string {
  return paiseToMoney(parsePaise(minuend) - parsePaise(subtrahend));
}

export function multiplyMoney(amount: MoneyInput, quantity: number | string): string {
  const parsed = typeof quantity === 'number' ? quantity : Number(quantity);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new TypeError(`Invalid money multiplier: ${String(quantity)}`);
  }
  return paiseToMoney(parsePaise(amount) * BigInt(parsed));
}

export function sumMoney(amounts: MoneyInput[]): string {
  return addMoney(...amounts);
}

export function compareMoney(left: MoneyInput, right: MoneyInput): number {
  const difference = parsePaise(left) - parsePaise(right);
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}

/** Indian short scale for analytics: 12,45,890 -> "12.46 lakh". */
export function formatIndianScale(amount: MoneyInput): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';
  const absolute = Math.abs(value);
  if (absolute >= 1_00_00_000) {
    return `${(value / 1_00_00_000).toLocaleString('en-IN', {
      maximumFractionDigits: 2,
    })} crore`;
  }
  if (absolute >= 1_00_000) {
    return `${(value / 1_00_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} lakh`;
  }
  if (absolute >= 1_000) {
    return `${(value / 1_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} thousand`;
  }
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);
}

export function formatCompactINR(amount: MoneyInput): string {
  return `₹${formatIndianScale(amount)}`;
}
