# India-first localization

VirtuaOps is English-first and India-first. The demo workspace, domain defaults and
formatting utilities target the Indian market while keeping the data model
multi-currency and multi-locale capable.

## Defaults

| Setting | Value | Source |
| --- | --- | --- |
| Locale | `en-IN` | `packages/shared/src/localization/config.ts` |
| Language | English (`en`) | same |
| Currency | `INR` | same |
| Currency symbol | `₹` | same |
| Timezone | `Asia/Kolkata` | same |
| Country | `IN` / India | same |
| Phone country code | `+91` | same |
| Address country | India | same |

New organizations receive these defaults in the API. Existing organizations keep
their stored `locale`, `currency`, `country` and `timezone`, so the platform can
still represent workspaces in other markets.

## Where localization lives

```text
packages/shared/src/localization/
  config.ts      locale, currency, country, demo references, payment/carrier lists
  currency.ts    INR formatting, exact paise arithmetic, lakh/crore scale
  numbers.ts     Indian digit grouping and percentages
  dates.ts       en-IN dates, 24-hour time, IST date keys
  phone.ts       +91 mobile normalization, formatting and demo detection
  addresses.ts   Indian address shape, PIN validation and postal formatting
  index.ts       public re-exports
packages/shared/src/gst.ts
                 GST-inclusive tax breakdown and totals
```

The API, worker, web app, MCP server and seed import these modules. Pages do not
implement their own currency or date formatting.

## Interface language

The UI is English today. Locale descriptors (`en-IN`), the organization locale
column and the date/number formatter signatures are structured so a `hi-IN`
translation can be added without changing money storage. No Hindi copy is forced
into the demo; see [ROADMAP.md](../../ROADMAP.md), Phase 11.

## Demonstration data

Every seeded organization, customer, product, order, payment, shipment, ticket,
invoice, AI run and knowledge document is fictional. Records are marked with
`isDemo` where the schema supports it and identifiers carry demo prefixes:

- GSTINs start with `DEMO-GSTIN-`.
- Payment references start with `DEMO-`.
- Tracking references start with `DEMO-TRACK-`.
- Seeded phone numbers are fictional demonstration data. Some use the
  `90000 000xx` block; none are real contact numbers and none should be called,
  messaged or used with a real provider.

No payment gateway, tax filing service, courier API, email provider or messaging
provider is connected. See [seed-data.md](./seed-data.md) and
[payment-methods.md](./payment-methods.md).

## Related documentation

- [Currency formatting](./currency-formatting.md)
- [Seed data](./seed-data.md)
- [Payment methods](./payment-methods.md)
- [Indian business workflows](./indian-business-workflows.md)
- [Database schema](../database/schema.md)
