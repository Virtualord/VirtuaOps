# Indian demo seed data

The seed creates a self-contained fictional Indian support operation. It runs
only through the explicit developer command `pnpm db:seed` (Prisma's
`prisma.seed` entry) and is not invoked by production startup.

## Demo login

```text
Email:    demo@virtuaops.ai
Password: VirtuaOps!2026
```

The demo account keeps the original login email and password. Its display name is
now `Aditya Patkar`, Head of Operations, and it is `OWNER` of all three demo
organizations. Other demo employees use the reserved `.example` domain and cannot
receive real email.

## Organizations

| Organization | City | Industry | Billing state | Approval threshold |
| --- | --- | --- | --- | --- |
| Narmada Home & Living | Bhopal, Madhya Pradesh | Home and lifestyle e-commerce | Madhya Pradesh | ₹5,000 |
| Deccan Pantry | Hyderabad, Telangana | Food and grocery e-commerce | Telangana | ₹3,000 |
| Kaveri Organics | Mysuru, Karnataka | Organic personal care | Karnataka | ₹2,500 |

All three use `en-IN`, `INR`, `IN`, `Asia/Kolkata`, `isDemo: true` and a
`DEMO-GSTIN-…` placeholder. The names are fictional sample businesses.

## Dataset

| Record | Count |
| --- | --- |
| Organizations | 3 |
| Employees | 8 |
| Customers | 26 (9 Narmada, 9 Deccan, 8 Kaveri) |
| Products | 24 (8 per organization) |
| Orders | 30 (10 per organization) |
| Payments | 31 (30 primary records plus one failed attempt) |
| Invoices | 30, one per order |
| Shipments | 25 (8–9 per organization) |
| Tickets | 49 (16 Narmada, 17 Deccan, 16 Kaveri) |
| Knowledge documents | 18 (6 per organization; 5 ready, 1 processing) |
| AI runs | 8 per organization, across queued/running/waiting/completed/failed |
| Approvals | 10 total (pending, approved and executed examples) |
| Notifications | 14, read and unread |
| Audit events | 23 |
| Integrations | 4 per organization (Shopify, Slack, webhook, disconnected helpdesk) |

Customers span Bhopal, Indore, Gwalior, Pune, Mumbai, New Delhi, Jaipur, Kochi,
Hyderabad, Vijayawada, Bengaluru, Chennai, Mangaluru, Mysuru,
Thiruvananthapuram, Hubballi, Lucknow, Ahmedabad, Guwahati, Chandigarh and
Kolkata. Addresses use fictional localities, realistic six-digit PIN codes and
the Indian postal line order.

Products carry HSN codes and per-product GST rates (5/12/18). Prices are
GST-inclusive INR decimal strings.

## Seed architecture

```text
packages/database/
  prisma/
    seed.ts                 orchestration, database writes, embeddings
  src/seed/
    types.ts                seed contracts and demo org slugs
    helpers.ts              deterministic dates and demo references
    organizations.ts        organizations, employees, demo credentials
    products.ts             catalog with HSN and GST rates
    customers.ts            customers, phones, addresses, GSTINs
    orders.ts               orders, payments, shipments and events
    knowledge.ts            policies and chunks
    tickets.ts              ticket threads and conversations
    ai.ts                   AI runs, approvals, notifications, audit, integrations
    seed-data.spec.ts       dataset integrity tests
```

Order totals and GST breakdowns are computed in the runner from product prices,
so a price change cannot desynchronize totals. Document chunks are embedded with
the deterministic `localHashEmbedding` and inserted into the pgvector column via
parameterized SQL. Knowledge files are written to `.data/uploads/seed/<org>/`; that
demo uploads directory is regenerated on every run.

## Repeatability and safety

- Before seeding, the runner deletes **only** the known demo slugs
  `narmada-home-living`, `deccan-pantry`, `kaveri-organics` and the legacy
  `northstar-supply`. Any other organization is never touched.
- Demo users are upserted by email, preserving the demo password hash behaviour.
- Staff accounts from the legacy `northstar-supply` demo are deleted only when
  they have no remaining memberships; an account attached to another workspace
  is kept.
- Re-running the seed produces the same demo data set; run it twice to verify.
- No production data, historical transactions or unrelated rows are modified.
- The seed is safe to run after the India localization migration; it does not
  drop the database.

## Verification

```bash
pnpm db:seed
pnpm --filter @virtuaops/database test
```

`seed-data.spec.ts` checks the three organizations, eight employees, 45–54
tickets, unique references, Indian phones and PIN codes, demo GSTIN prefixes,
INR amounts, cross-record foreign keys and the absence of stale USD/cent fields.
