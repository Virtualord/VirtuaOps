import {
  addMoney,
  minorToMoney,
  moneyToMinor,
  normalizeMoney,
  type MoneyInput,
} from './localization/currency';

export interface GstLineInput {
  unitPrice: MoneyInput;
  quantity: number;
  /** GST percentage, for example 5, 12 or 18. */
  gstRate: MoneyInput;
}

export interface GstBreakdown {
  taxableAmount: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
  totalAmount: string;
  intraState: boolean;
}

function normalizeState(value: string): string {
  return value.trim().toLowerCase();
}

function divideRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

/**
 * Calculates an Indian GST breakdown for GST-inclusive retail prices.
 *
 * Prices in the demo catalog are treated as the amount the customer pays. The
 * taxable value is derived from the inclusive price, then split into CGST/SGST
 * for intra-state supply or IGST for inter-state supply. This is demonstration
 * logic only, not tax advice.
 */
export function calculateInclusiveGst(
  lines: GstLineInput[],
  sellerState: string,
  placeOfSupply: string,
): GstBreakdown {
  if (lines.length === 0) {
    return {
      taxableAmount: '0.00',
      cgst: '0.00',
      sgst: '0.00',
      igst: '0.00',
      totalTax: '0.00',
      totalAmount: '0.00',
      intraState: normalizeState(sellerState) === normalizeState(placeOfSupply),
    };
  }

  let grossTotal = 0n;
  let taxableTotal = 0n;
  let taxTotal = 0n;

  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 0) {
      throw new TypeError(`Invalid GST line quantity: ${String(line.quantity)}`);
    }
    const unitPrice = moneyToMinor(line.unitPrice);
    const rateBasisPoints = moneyToMinor(normalizeMoney(line.gstRate));
    if (unitPrice < 0n || rateBasisPoints < 0n || rateBasisPoints > 10_000n) {
      throw new TypeError('GST amounts and rates must be non-negative');
    }
    const gross = unitPrice * BigInt(line.quantity);
    const taxable = divideRound(gross * 10_000n, 10_000n + rateBasisPoints);
    grossTotal += gross;
    taxableTotal += taxable;
    taxTotal += gross - taxable;
  }

  const intraState = normalizeState(sellerState) === normalizeState(placeOfSupply);
  let cgst = 0n;
  let sgst = 0n;
  let igst = 0n;
  if (intraState) {
    cgst = divideRound(taxTotal, 2n);
    sgst = taxTotal - cgst;
  } else {
    igst = taxTotal;
  }

  return {
    taxableAmount: minorToMoney(taxableTotal),
    cgst: minorToMoney(cgst),
    sgst: minorToMoney(sgst),
    igst: minorToMoney(igst),
    totalTax: minorToMoney(taxTotal),
    totalAmount: minorToMoney(grossTotal),
    intraState,
  };
}

/** The GST-inclusive total of a set of lines. */
export function inclusiveTotal(lines: Array<{ unitPrice: MoneyInput; quantity: number }>): string {
  return addMoney(
    ...lines.map((line) => minorToMoney(moneyToMinor(line.unitPrice) * BigInt(line.quantity))),
  );
}
