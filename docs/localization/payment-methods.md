# Indian payment methods

Payments in VirtuaOps are **simulated ledger records**. No payment gateway, UPI
switch, card network or bank connection exists. The purpose is to demonstrate
support and approval workflows, not to move money.

## Supported methods

| Code | UI label | Typical use |
| --- | --- | --- |
| `UPI` | UPI | Instant retail payments |
| `CASH_ON_DELIVERY` | Cash on delivery | Courier collects cash |
| `CREDIT_CARD` | Credit card | Card checkout |
| `DEBIT_CARD` | Debit card | Card checkout and refunds |
| `NET_BANKING` | Net banking | Bank redirect checkout |
| `WALLET` | Wallet | Prepaid wallet balance |
| `NEFT` | NEFT | Manual bank transfer |
| `IMPS` | IMPS | Immediate bank transfer |

The enum lives in `packages/shared/src/domain.ts` and is mirrored in Prisma and
the validation schemas.

## Payment statuses

| Status | Meaning |
| --- | --- |
| `PENDING` | Awaiting confirmation or settlement |
| `SUCCESS` | Recorded as paid in the demo ledger |
| `FAILED` | Attempt rejected, timed out or cash not collected |
| `PARTIALLY_REFUNDED` | Part of the original amount refunded |
| `REFUNDED` | Full amount refunded |

`refundedAmount` remains a decimal string and is only set once a refund has been
executed. A refund is never described as complete before the approval executor
records it.

## Demo references and providers

- References start with `DEMO-`; seeded examples look like
  `DEMO-NAR-PAY-0001`, `DEMO-DEC-PAY-0003`, `DEMO-KAV-PAY-0010`.
- Payment `provider` values are visibly simulated, for example
  `Demo UPI simulator`, `Demo card simulator`, `Demo courier cash collection`.
- No UPI ID, card number, CVV, account number or OTP is generated or stored.
- Invoices and payment records carry the `Demo invoice — not a tax document`
  notice where applicable.

## Seeded scenarios

| Scenario | Record |
| --- | --- |
| Successful UPI payment | NAR-1091, DEC-2041, KAV-3011 |
| UPI debit reported, settlement pending | DEC-2043 (`PENDING`), ticket #2017 |
| Failed online attempt followed by successful card payment | NAR-1093 has a failed `DEMO-NAR-PAY-FAIL-0001` UPI attempt and a successful card payment |
| Cash on delivery collected | NAR-1092, KAV-3013 |
| COD not collected, parcel returned | NAR-1096 (`FAILED`) |
| Partial refund | DEC-2050 (`PARTIALLY_REFUNDED`, ₹269 of a ₹538 order) |
| Full refund | NAR-1100 (₹4,990), KAV-3016 (₹648) |
| Net banking payment | DEC-2045, KAV-3019 |
| NEFT / IMPS / wallet | NAR-1094, NAR-1099, DEC-2049 |

The payments array on an order can contain more than one attempt, so support can
distinguish a failed attempt from the successful payment.

## Refunds and approvals

Refund amounts come from persisted order/payment data, never from model text. AI
proposals use decimal strings, and the server checks the organization's
`approvalThreshold`:

- Narmada Home & Living: ₹5,000
- Deccan Pantry: ₹3,000
- Kaveri Organics: ₹2,500

Sensitive refunds and reshipments create an approval; the executor is a separate
server-side step with an idempotency key. Executed actions are recorded as
internal demo actions; no bank credit occurs.

## Future integration notes

A real integration would need a PCI-compliant card flow, a UPI PSP, webhook
verification, settlement reconciliation and refund status polling. None of that is
implemented or implied by the demo. Seeded phone numbers and addresses must not be
used with real payment or messaging providers.
