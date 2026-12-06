# VirtuaOps

**Intelligent Operations. Human-Controlled Automation.**

VirtuaOps is a multi-tenant business operations and customer support platform. Support teams use it to investigate customer issues with AI agents that read company knowledge, inspect real orders and shipments, propose resolutions, and pause for human approval before sensitive actions are executed.

> **Portfolio project status:** the repository is under active development. Features and infrastructure are documented as complete only after they are implemented and verified. See [ROADMAP.md](./ROADMAP.md) for the current, honest status.

## The problem

Support agents spend much of their day gathering context: reading policies, checking shipment tracking, confirming order state, and drafting repetitive responses. Fully autonomous agents are not appropriate for refunds or reshipments without guardrails.

VirtuaOps combines a production-shaped support workspace with a controlled AI operations loop:

1. A customer issue is captured as a ticket.
2. The AI workflow classifies the issue and retrieves the relevant policy with tenant-scoped RAG.
3. It investigates persisted order and shipment records through strongly validated business tools.
4. It produces an evidence-backed resolution proposal.
5. Sensitive operations create a durable approval request.
6. The workflow pauses. A human approves or rejects with full context.
7. Only an independent server-side executor can perform the approved action, idempotently.
8. The customer response is drafted, the ticket is updated, and the full chain is audited and broadcast in real time.

## Architecture at a glance

```text
┌─────────────────┐        ┌──────────────────────────────┐
│  Next.js web    │──HTTP──▶  Express 5 API (modular)    │
│  App Router     │◀─WS────│  auth · tickets · approvals   │
└─────────────────┘        └───────┬──────────────┬───────┘
                                   │              │
                            PostgreSQL 17     Redis / BullMQ
                            Prisma + pgvector  outbox publisher
                                   │              │
┌─────────────────┐        ┌───────▼──────────────▼───────┐
│  MCP server     │───────▶│  Worker                      │
│  Streamable HTTP│        │  LangGraph · RAG · tools     │
└─────────────────┘        └──────────────────────────────┘
```

- **Modular monolith API** for transactional consistency and a clear operational boundary.
- **PostgreSQL** as the source of truth, with **pgvector** for semantic retrieval.
- **Transactional outbox** so business changes and event publication cannot diverge.
- **BullMQ workers** for ticket investigation and document ingestion, with retries and dead-letter handling.
- **LangGraph** for a durable, resumable human-in-the-loop workflow.
- **Socket.IO** for organization-scoped operational updates.
- **NVIDIA Nemotron** through an OpenAI-compatible provider adapter, with a deterministic mock provider for local development and CI.

More detail: [ARCHITECTURE.md](./ARCHITECTURE.md) · [DESIGN.md](./DESIGN.md) · [SECURITY.md](./SECURITY.md) · [docs/decisions](./docs/decisions).

## Technology

| Layer | Choices |
| --- | --- |
| Web | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, shadcn-style primitives, Motion, TanStack Query, Recharts, React Hook Form, Zod |
| API | Node.js, Express 5, Prisma 6, PostgreSQL 17, pgvector, Redis, BullMQ, JOSE, Argon2id, Pino |
| AI | LangGraph.js, OpenAI-compatible NVIDIA inference, Zod-validated tools, configurable embeddings |
| Integration | MCP TypeScript SDK (Streamable HTTP), Socket.IO |
| Delivery | Docker Compose, GitHub Actions, AWS ECS/Fargate, RDS, ElastiCache, S3, ECR, CloudWatch |
| Quality | Vitest, Supertest, Playwright, k6, OpenTelemetry |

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
infra/          Container, AWS and observability assets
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

The seed creates a demo organization with realistic customers, orders, shipments, tickets, policies, approvals and AI runs.

### 4. Run

```bash
pnpm dev          # API :4000, web :3000, worker
pnpm dev:mcp      # MCP server :4100
```

Demo login: `demo@virtuaops.ai` / `VirtuaOps!2026`.

The default `.env.example` uses `AI_PROVIDER=mock`, a deterministic local provider that exercises the full investigation, approval and response workflow. Set `AI_PROVIDER=nvidia` and provide `NVIDIA_API_KEY` to use hosted Nemotron inference.

### Verification

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Security posture

- Organization context is never trusted from the browser without an active membership check.
- Refresh tokens are opaque, hashed at rest, rotated, and reuse-detected.
- Access and refresh tokens are `HttpOnly` cookies; state-changing requests require a CSRF double-submit token.
- AI tool arguments are validated before any business operation. Approval authority is checked in server code, independently of the model.
- Uploaded knowledge is treated as untrusted data, never as instructions.
- No inference key reaches the browser. No prompt or hidden reasoning trace is written to audit records.

Read [SECURITY.md](./SECURITY.md) for the full model and reporting guidance.

## License

MIT. See [LICENSE](./LICENSE).
