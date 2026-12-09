# Currency formatting and money handling

## Contract

Money is **INR** for the demo workspaces. PostgreSQL stores it as
`Decimal(14,2)`; the API returns canonical decimal strings such as `"4299.00"`.
JavaScript floating-point arithmetic is never used to calculate money.

- Valid input: digits with up to two decimal places (`499`, `"1299.00"`).
- Invalid input: `"₹1,299"`, grouping separators, more than two decimals, `NaN`.
- Internally amounts are converted to exact integer **paise** with `BigInt`.
- `formatINR` is used only for presentation; it never feeds a calculation.

## Formatting examples

```ts
formatINR(499);          // ₹499.00
formatINR('1299');       // ₹1,299.00
formatINR(123_456);      // ₹1,23,456.00
formatINR(1_234_567);    // ₹12,34,567.00
formatINR(12_345_678);   // ₹1,23,45,678.00
```

These exact cases are asserted in
`packages/shared/src/localization/localization.spec.ts`.

The implementation uses `Intl.NumberFormat('en-IN', { style: 'currency',
currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })`, so
grouping follows the Indian system: thousands, then lakh (1,00,000), then crore
(1,00,00,000).

## Exact arithmetic helpers

| Helper | Purpose |
| --- | --- |
| `normalizeMoney` | validate and return a two-decimal string |
| `moneyToMinor` / `minorToMoney` | exact paise conversion for `BigInt` math |
| `addMoney`, `subtractMoney`, `sumMoney` | exact addition and subtraction |
| `multiplyMoney` | exact multiplication by a non-negative integer quantity |
| `compareMoney` | comparison without float coercion |
| `isValidMoney` | input guard for request payloads |

Example:

```ts
addMoney('0.10', '0.20');          // "0.30"
multiplyMoney('1499.00', 3);       // "4497.00"
sumMoney(['499.00', '799.50']);    // "1298.50"
```

Order totals use `inclusiveTotal` from `packages/shared/src/gst.ts`, which
multiplies paise by quantity and sums exactly.

## Indian short scale in analytics

`formatIndianScale` and `formatCompactINR` provide lakh/crore summaries while
tables and invoices keep the full amount:

```ts
formatIndianScale(12_45_890);  // "12.46 lakh"
formatIndianScale(1_23_45_678); // "1.23 crore"
formatCompactINR(12_45_890);   // "₹12.46 lakh"
```

## API serialization

Prisma `Decimal` values are converted recursively by
`apps/api/src/http/serialize.ts` before every JSON response, and by explicit
mapping in routes. Clients receive strings, not JSON numbers, so large amounts
cannot lose precision. The web client types (`apps/web/src/lib/types.ts`) reflect
the decimal-string contract.

## Historical values

The India localization migration converts integer minor units to `Decimal` using
the original 100:1 ratio and leaves the stored currency code untouched. Existing
values keep their original currency code and are never silently relabeled as
INR. The India demo records are new seed rows that explicitly set
`currency: "INR"`; see [seed-data.md](./seed-data.md).
