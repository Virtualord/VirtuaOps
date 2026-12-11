# VirtuaOps

**Intelligent Operations. Human-Controlled Automation.**

VirtuaOps is a multi-tenant business operations and customer support platform. Support teams use it to investigate customer issues with an AI workflow that reads company knowledge, loads real orders and shipments, proposes resolutions, and requires human approval before sensitive actions are executed.

The demo workspace is **India-first**: `en-IN` locale, INR (`₹`), `Asia/Kolkata` time, Indian addresses and phone numbers, GST-aware invoices and simulated Indian payment and courier records. See [India-first localization](#india-first-localization).

> **Portfolio project status:** the repository is under active development. Features and infrastructure are documented as complete only after they are implemented and verified. See [ROADMAP.md](./ROADMAP.md) for the current, honest status.

## The problem

Support agents spend much of their day gathering context: reading policies, checking shipment tracking, confirming order state, and drafting repetitive responses. Fully autonomous agents are not appropriate for refunds or reshipments without guardrails.

VirtuaOps combines a production-shaped support workspace with a controlled AI operations loop:

1. A customer issue is captured as a ticket.
2. The AI workflow classifies the issue and retrieves the relevant policy with tenant-scoped RAG.
3. Server code loads the persisted order and shipment context, then asks the model for a strict, Zod-validated triage object.
4. It produces an evidence-backed resolution proposal.
5. Sensitive operations create a durable approval request; the run waits in `WAITING_FOR_APPROVAL`.
6. A human approves or rejects with full context.
7. Only an independent server-side executor can record the approved action, idempotently.
8. The customer response is drafted, the ticket is updated, and the full chain is audited and broadcast in real time.

## Architecture at a glance

```text
┌─────────────────┐        ┌──────────────────────────────┐
│  Next.js web    │──HTTP──▶  Express 5 API (modular)    │
│  App Router     │◀─WS────│  auth · tickets · approvals   │
└─────────────────┘        └───────┬──────────────┬───────┘
                                   │              │
                            PostgreSQL 17     Redis / BullMQ
                            Prisma + pgvector  queues + realtime
                                   │              │
                                   │       ┌──────▼───────────────┐
                                   │       │  Worker              │
                                   │       │  outbox relay · RAG  │
                                   │       │  LangGraph           │
                                   │       └──────────────────────┘
                                   │
┌─────────────────┐                │
│  MCP server     │──────HTTP──────┘
│  stdio / HTTP   │  (public API, member credentials)
└─────────────────┘
```

- **Modular monolith API** for transactional consistency and a clear operational boundary.
- **PostgreSQL** as the source of truth, with **pgvector** for semantic retrieval.
- **Transactional outbox** so business changes and event publication cannot diverge.
- **BullMQ workers** for ticket investigation and document ingestion, with retries, backoff and failed-job retention.
- **LangGraph** for a durable, auditable human-in-the-loop investigation workflow; the approval decision is a separate durable step.
- **Socket.IO** for organization-scoped operational updates.
- **NVIDIA Nemotron** through an OpenAI-compatible provider adapter, with a deterministic mock provider for local development and CI.

More detail: [ARCHITECTURE.md](./ARCHITECTURE.md) · [DESIGN.md](./DESIGN.md) · [SECURITY.md](./SECURITY.md) · [docs/decisions](./docs/decisions).

## Technology

| Layer | Choices |
| --- | --- |
| Web | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, shadcn-style primitives, Motion, TanStack Query, Recharts, React Hook Form, Zod |
| API | Node.js, Express 5, Prisma 6, PostgreSQL 17, pgvector, Redis, BullMQ, JOSE, Argon2id, Pino |
| AI | LangGraph.js, OpenAI-compatible NVIDIA inference, Zod-validated triage contract, configurable embeddings |
| Integration | MCP TypeScript SDK (Streamable HTTP), Socket.IO |
| Delivery | Docker Compose assets, GitHub Actions CI, documented AWS ECS/Fargate target |
| Quality | Vitest, Supertest, ESLint, Prettier, TypeScript strict mode |

## Monorepo

```text
apps/
  web/          Next.js application
  api/          Express API and Socket.IO server
  worker/       BullMQ workers, RAG ingestion, AI workflows
  mcp-server/   Tenant-aware MCP server
packages/
  config/       Typed environment configuration
  database/     Prisma schema, migrations, client, seed
  shared/       Domain types, permissions, API contracts, utilities
  validation/   Shared Zod schemas
infra/          Docker assets; AWS and monitoring are documented targets
docs/           Architecture, decisions, API, database and AI documentation
```

## Local development

### Prerequisites

- Node.js 22+ (developed on Node 26)
- pnpm 10+
- PostgreSQL 17 with the `vector` extension
- Redis 7+
- Docker (optional, easiest path)

### 1. Install and configure

```bash
git clone <repository-url> virtuaops
cd virtuaops
pnpm install
cp .env.example .env
```

Generate a secret and put it in `.env`:

```bash
openssl rand -base64 48
```

### 2. Start infrastructure

With Docker:

```bash
docker compose up -d postgres redis
```

Without Docker on a Nix-enabled machine:

```bash
pnpm services:up
```

### 3. Prepare the database

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

The seed resets only the three known demo workspaces — **Narmada Home & Living** (Bhopal), **Deccan Pantry** (Hyderabad) and **Kaveri Organics** (Mysuru) — and never deletes non-demo organizations. It creates eight named employees, 26 customers, 24 products, 30 orders with simulated payments and shipments, 49 tickets, 18 knowledge documents, plus AI runs, approvals, notifications, audit events and integrations. Re-running it is safe for non-demo data.

### 4. Run

```bash
pnpm dev          # API :4000, web :3000, worker
pnpm dev:mcp      # MCP server :4100
```

Demo login: `demo@virtuaops.ai` / `VirtuaOps!2026`. The demo user is the owner of all three demo organizations; switch workspace from the organization menu.

The default `.env.example` uses `AI_PROVIDER=mock`, a deterministic local provider that exercises the full investigation, approval and response workflow. Set `AI_PROVIDER=nvidia` and provide `NVIDIA_API_KEY` to use hosted Nemotron inference.

### India-first localization

All defaults live in `packages/shared/src/localization` and are shared by the API, worker, web app and seed:

- `en-IN` locale, English interface, INR currency and `Asia/Kolkata` timezone; the schema is structured so a Hindi locale can be added later.
- Money is PostgreSQL `Decimal(14,2)` and travels through API responses as canonical decimal strings such as `"4299.00"`. Helpers in `currency.ts` use exact paise integers, never binary floating point. Analytics add lakh/crore short forms.
- Phone numbers are validated as `+91` mobile numbers, addresses use Indian six-digit PIN codes and the Indian postal line order.
- GST is computed inclusive of the retail price, with CGST/SGST for intra-state supply and IGST for inter-state supply. Invoices carry GSTIN, HSN, place of supply and the notice `Demo invoice — not a tax document`.
- Payment methods are UPI, cash on delivery, credit/debit card, net banking, wallet, NEFT and IMPS. Couriers are India Post, Delhivery, Blue Dart, DTDC, Ecom Express and Shadowfax. Every payment reference, tracking number and GSTIN is prefixed `DEMO-`, and no payment, tax or courier integration is real.

Deeper reference: [India market](./docs/localization/india-market.md) · [currency formatting](./docs/localization/currency-formatting.md) · [seed data](./docs/localization/seed-data.md) · [payment methods](./docs/localization/payment-methods.md) · [Indian business workflows](./docs/localization/indian-business-workflows.md).

### MCP server

The MCP process uses the official TypeScript SDK and acts as a **real workspace member** over the public HTTP API. It signs in with `MCP_EMAIL`/`MCP_PASSWORD`, keeps the access and refresh cookies, sends the CSRF token on writes, and is scoped to `MCP_ORGANIZATION_ID` (or the account's first organization). It is not a database back door and approval decisions are deliberately not exposed as tools.

For a local stdio client (Claude Desktop, Cursor, Inspector), add an entry like:

```json
{
  "mcpServers": {
    "virtuaops": {
      "command": "pnpm",
      "args": ["--dir", "/absolute/path/to/virtuaops", "--filter", "@virtuaops/mcp-server", "start"],
      "env": {
        "MCP_EMAIL": "demo@virtuaops.ai",
        "MCP_PASSWORD": "VirtuaOps!2026"
      }
    }
  }
}
```

Keep that file outside the repository: it contains a password. For a shared HTTP deployment:

```bash
MCP_TRANSPORT=http \
MCP_HOST=127.0.0.1 \
MCP_API_TOKEN="$(openssl rand -hex 32)" \
pnpm dev:mcp
```

Then connect an MCP client to `http://localhost:4100/mcp` with `Authorization: Bearer <token>`; `GET /health` is unauthenticated. The server refuses to bind a non-loopback address without a token. Set `MCP_ALLOW_WRITES=false` for a read-only deployment. See [docs/api/mcp.md](./docs/api/mcp.md) for the tool inventory and safety model.

### Verification

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Docker Compose assets live in [docker-compose.yml](./docker-compose.yml) and [infra/docker](./infra/docker). They are provided for a reproducible local stack; this repository does not create or deploy cloud resources. For a zero-cost whole-stack deployment, see [Free single-VM deployment](./docs/deployment/free-vps.md). To run the same stack from a home server without opening router ports, see [Home server + Cloudflare Tunnel](./docs/deployment/home-server-cloudflare.md). If you do not own a domain, see [Home server + Tailscale Funnel](./docs/deployment/tailscale-funnel.md). For a no-card cloud deployment on free tiers (Render + Neon + Upstash), see [Render free deployment](./docs/deployment/render-free.md).

## Security posture

- Organization context is never trusted from the browser without an active membership check.
- Refresh tokens are opaque, hashed at rest, rotated, and reuse-detected.
- Access and refresh tokens are `HttpOnly` cookies; state-changing requests require a CSRF double-submit token.
- AI model output is validated before any state change. Approval authority is checked in server code, independently of the model.
- Uploaded knowledge is treated as untrusted data, never as instructions.
- No inference key reaches the browser. No prompt or hidden reasoning trace is written to audit records.

Read [SECURITY.md](./SECURITY.md) for the full model and reporting guidance.

## License

MIT. See [LICENSE](./LICENSE).
