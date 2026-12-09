# Indian business workflows

This page describes the domain behaviour the demo is designed to show. All
policies, taxes, payments and courier events are simulated; nothing here is legal,
tax or financial advice.

## Orders, invoices and GST

The order flow is built for an Indian e-commerce operation:

1. Customer and shipping address determine the **place of supply**.
2. Product prices are GST-inclusive INR decimal strings.
3. `calculateInclusiveGst` derives the taxable value and tax from the inclusive
   price using per-product rates (5/12/18%).
4. The invoice records the seller state and customer billing state. Same state
   produces CGST + SGST; a different state produces IGST.
5. Every seeded invoice includes GSTIN, HSN lines, place of supply, taxable
   amount, tax split, total and the notice
   `Demo invoice — not a tax document`.

Relevant files:

- `packages/shared/src/gst.ts` — inclusive GST math.
- `apps/api/src/modules/orders/orders.routes.ts` — order creation and invoice.
- `packages/database/prisma/schema.prisma` — invoice, GST and address fields.

Demo GSTINs always start with `DEMO-GSTIN-`. Validation rejects a GSTIN without
that prefix, so the demo cannot accidentally store a plausible real identifier.
No GST return, e-invoice or e-way-bill integration exists.

### Example

A Bhopal seller shipping a ₹1,499 bedsheet to Madhya Pradesh at 12% GST:

```text
Total payable   ₹1,499.00
Taxable value   ₹1,338.39
CGST            ₹80.31
SGST            ₹80.30
IGST            ₹0.00
```

The same order delivered to Karnataka would show ₹160.61 as IGST instead. These
numbers are asserted in the shared localization tests.

## Couriers and shipment states

Supported simulated carriers:

- India Post
- Delhivery
- Blue Dart
- DTDC
- Ecom Express
- Shadowfax

Shipment states: `PENDING`, `LABEL_CREATED`, `PICKED_UP`, `IN_TRANSIT`,
`OUT_FOR_DELIVERY`, `DELIVERED`, `DELAYED`, `FAILED`, `RETURN_TO_ORIGIN`,
`RETURNED`, `LOST`.

Seeded scenarios include:

- Delayed in transit with no scan movement (NAR-1093, DEC-2046).
- Out for delivery / customer availability (DEC-2044).
- COD collection failure and return to origin (NAR-1096).
- Delivered but customer reports non-receipt (KAV-3019 ticket thread).
- Lost parcel after a hub scan (KAV-3019).
- Return pickup and replacement approvals.
- Address/landmark and PIN-code corrections in support conversations.

Tracking numbers always start with `DEMO-TRACK-`. Carrier names are used only to
make the fictional operations legible; no carrier API is connected and no real
tracking lookup is possible.

## Support categories and scenarios

Ticket categories: `ORDER_STATUS`, `PAYMENT`, `DELIVERY_ISSUE`,
`REFUND_REQUEST`, `RETURN_REQUEST`, `PRODUCT_QUESTION`, `PRODUCT_ISSUE`,
`BILLING`, `ACCOUNT` and `OTHER`.

The 49 seeded tickets cover the required Indian support patterns:

| Scenario | Example ticket |
| --- | --- |
| UPI debited, order shows pending | #2017 on DEC-2043 |
| Duplicate UPI debit concern | #1012 on NAR-1097 |
| Delayed delivery with stale tracking | #1006 on NAR-1093, #2003 on DEC-2046 |
| GST invoice correction / IGST question | #1005, #2002 |
| COD confirmation / failed COD delivery | #3012, #1003 |
| Damaged or leaking product | #1002, #2004 |
| Return pickup and replacement | #1007, #2001 |
| Refund after return or lost parcel | #1010, #3014 |
| PIN-code or address mismatch | Delivery conversations |
| Product care and safety question | #3001, #3002, #2016 |

Every conversation uses Indian names, cities, payment references and support
language. No real customer, order or conversation is represented.

## Knowledge and AI workflow

Each organization has its own knowledge base. The worker retrieves only documents
belonging to the ticket's organization (tenant-scoped pgvector search) and passes
the excerpts to the AI provider as untrusted data.

Documents cover shipping, returns/refunds, payments/UPI/COD, GST invoicing,
product care/warranty and customer communication. One document per organization
stays in `PROCESSING` so ingestion states are visible in the UI.

AI proposals use the `amount` decimal-string contract. The server, not the model,
decides whether an approval is required:

- Narmada threshold: ₹5,000
- Deccan threshold: ₹3,000
- Kaveri threshold: ₹2,500

A `RESHIPMENT` or `REFUND` creates a durable approval with evidence. The approval
executor records an internal demo action and never calls a payment or courier
provider. Approval decisions are not exposed as MCP tools.

## Communication and data safety

- Seeded phone numbers are demonstration-only. Do not call, SMS or WhatsApp them.
- Seeded addresses are fictional and must not be used with real shipping APIs.
- No real email is sent from `.example` addresses.
- The interface is English (`en-IN`) today; the locale is modeled so Hindi can be
  added without changing the domain or money storage.
- CSV/export and dashboard formatting use the shared INR formatters rather than
  ad-hoc symbols.

## Related documentation

- [India market defaults](./india-market.md)
- [Currency and money contract](./currency-formatting.md)
- [Demo seed data](./seed-data.md)
- [Payment methods](./payment-methods.md)
- [Database schema](../database/schema.md)
