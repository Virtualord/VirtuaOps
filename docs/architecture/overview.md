# Architecture overview

VirtuaOps is a TypeScript monorepo. The API is a modular monolith; the web app, worker and MCP server are separate processes. PostgreSQL is the source of truth and Redis carries queues and real-time fan-out.

See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the full rationale and [ADR-0001](../decisions/0001-modular-monolith.md) for the process split.

## Processes

| Process | Entry point | Responsibility |
| --- | --- | --- |
| Web | `apps/web` (Next.js App Router) | Client-rendered workspace shell, forms, live invalidation |
| API | `apps/api/src/server.ts` | HTTP API, auth, tenant authorization, writes, Socket.IO gateway |
| Worker | `apps/worker/src/index.ts` | BullMQ consumers, outbox relay, LangGraph investigation, RAG ingestion, approval execution |
| MCP | `apps/mcp-server/src/index.ts` | stdio/HTTP MCP tools, authenticated through the public API |
| PostgreSQL | pgvector image or managed | Tenant data, durable workflow state, outbox, idempotency |
| Redis | Redis 7+ | BullMQ queues, Socket.IO adapter/pub-sub |

## API request lifecycle

1. Helmet-style headers and CORS with credentials are applied.
2. The global rate limiter runs, then `express.json` and cookie parsing.
3. `/health/*`, `/docs` and `/openapi.json` are mounted before CSRF.
4. `/api/v1` passes through CSRF double-submit validation for mutating methods.
5. Route middleware verifies the access JWT and attaches the authenticated actor.
6. Tenant routes call `attachTenant`: the organization ID from the URL is checked against an active membership, and permissions are resolved from the role.
7. Zod validates params, query and body. Validation failures return a structured `400`.
8. The module runs its business transaction: tenant-scoped reads/writes, optimistic version check, audit row, outbox event and notification in the same PostgreSQL transaction.
9. The outbox relay later publishes the event to Redis; the real-time gateway fans it out to `org:<id>` rooms.
10. Errors are normalized by the central handler with a request ID; secrets and stack traces are not sent to clients.

## Module map

| Module | Main routes |
| --- | --- |
| `auth` | register, login, refresh, logout, CSRF, session |
| `organizations` | profile, members, invitations |
| `customers` | search, create, detail, update |
| `orders` | products, orders, shipments |
| `tickets` | list, create, detail, update, assign, status, messages, investigate |
| `approvals` | list/detail, approve, reject |
| `insights` | AI runs, analytics, audit, notifications |
| `knowledge` | upload, list, detail, retry, delete, semantic search |
| `meta` | health, OpenAPI, route index |

## Data ownership

Every tenant-owned row carries `organizationId`. Queries include it explicitly, even when an ID is globally unique. Composite indexes lead with `organizationId`. Relations that cross tenants are validated in code, and the database has foreign keys for referential integrity. Row-level security is an optional defence-in-depth layer; it is not the primary boundary in this build (see [SECURITY.md](../../SECURITY.md)).

## Consistency and concurrency

- Business writes, audit records, notifications and outbox events share one Prisma transaction.
- Ticket updates use a `version` column with conditional updates (`updateMany` with the expected version); a stale client receives `409`.
- AI runs are claimed with a conditional status update, so duplicate BullMQ deliveries cannot run the same investigation twice.
- Approval decisions are conditional on `status = PENDING` and use a unique idempotency key.
- Outbox events are marked published after Redis accepts them; consumers are idempotent where the side effect is durable.

## Failure boundaries

| Failure | Behaviour |
| --- | --- |
| PostgreSQL unavailable | API readiness fails; requests fail closed |
| Redis unavailable | API serves reads/writes; queue work stalls; real-time falls back locally |
| Worker down | Runs stay `QUEUED`; approvals stay `PENDING`; UI shows the durable state |
| AI provider error | Run marked `FAILED` with an error message; no proposal or approval is fabricated |
| MCP API down | MCP tools return tool errors; the process stays up and retries sign-in on demand |
| Stale version | `409` with the current state, no silent overwrite |

## Scaling notes

- API and web are stateless behind a load balancer; Socket.IO needs the Redis adapter, which is enabled when Redis is reachable.
- Workers scale by queue depth. Investigation and ingestion queues are separate so uploads cannot starve triage.
- MCP HTTP is a shared deployment per configured member; run more processes/members for isolation.
- Postgres connection limits are the practical ceiling: tune Prisma pool sizes before adding replicas.
