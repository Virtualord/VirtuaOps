# Architecture

VirtuaOps is a TypeScript monorepo for multi-tenant support operations with controlled AI automation. It is intentionally a **modular monolith at the API boundary**, supported by separate worker, real-time and MCP processes. This keeps transactional business rules coherent while still allowing independent scaling of inference, ingestion and external tool traffic.

## 1. System context

```text
                              ┌───────────────────────────────┐
                              │ Browser                       │
                              │ Next.js App Router, React 19  │
                              └───────┬───────────────┬───────┘
                               HTTPS  │               │ Socket.IO (WSS)
                                      ▼               ▼
┌───────────────────────────────────────────────────────────────────────┐
│ Edge / load balancer                                                  │
└───────────────┬───────────────────────────────────────────────────────┘
                │
      ┌─────────┴──────────┬──────────────────────┐
      ▼                    ▼                      ▼
┌─────────────┐     ┌─────────────┐       ┌──────────────┐
│ web         │     │ api         │◀─────▶│ mcp-server   │
│ Next.js     │     │ Express 5   │  HTTP │ MCP SDK      │
└─────────────┘     └──┬────┬──┬──┘       └──────┬───────┘
                       │    │  │                 │
              ┌────────┘    │  └──────────┐      │
              ▼             ▼             ▼      ▼
        ┌───────────┐  ┌─────────┐   ┌──────────────┐
        │PostgreSQL │  │ Redis   │   │ Object store │
        │+ pgvector │  │ BullMQ  │   │ S3 / local   │
        └─────┬─────┘  └────┬────┘   └──────┬───────┘
              │             │               │
              │        ┌────▼─────────┐     │
              └────────▶ worker      │◀────┘
                       │ outbox relay │
                       │ AI · RAG     │
                       └──────┬───────┘
                              │ HTTPS
                              ▼
                 NVIDIA hosted inference (OpenAI-compatible)
```

### Runtime units

| Unit | Responsibility | Scale profile |
| --- | --- | --- |
| `apps/web` | UI, SSR shell, client data fetching | Stateless, CDN/edge friendly |
| `apps/api` | HTTP API, auth, tenant authorization, business writes, Socket.IO gateway | Stateless; scale horizontally behind ALB, Redis adapter for sockets |
| `apps/worker` | BullMQ consumers, AI workflow, retrieval, document extraction/embedding, notifications | Scale by queue depth; no inbound public traffic |
| `apps/mcp-server` | External MCP tools over stdio or Streamable HTTP, signed in as a real member through the public API | Separate process and token boundary, low concurrency |
| `packages/database` | Prisma schema, generated client, migrations, seed | Library |
| `packages/shared` | Domain enums, permissions, types, errors, formatting | Library |
| `packages/validation` | Shared Zod request/response schemas | Library |
| `packages/config` | Validated environment loader | Library |

## 2. Design decisions

- **[ADR-0001](./docs/decisions/0001-modular-monolith.md):** modular monolith rather than microservices. Ticket, message, audit and outbox writes must share a transaction.
- **[ADR-0002](./docs/decisions/0002-postgresql-pgvector.md):** PostgreSQL + pgvector instead of a separate vector database. Tenant filtering and relational truth stay in one system.
- **[ADR-0003](./docs/decisions/0003-bullmq-and-outbox.md):** BullMQ for work distribution; transactional outbox for reliable event creation.
- **[ADR-0004](./docs/decisions/0004-tenant-isolation.md):** every query is scoped in application code, membership is verified per request, and RLS is available as defence in depth.
- **[ADR-0005](./docs/decisions/0005-ai-tool-safety.md):** model output is untrusted input; the current workflow validates a triage object, and any future model-invoked tool must re-authorize on the server.
- **[ADR-0006](./docs/decisions/0006-approval-workflow.md):** approvals are durable rows and execution is idempotent; the graph itself is not resumed after a decision.
- **[ADR-0007](./docs/decisions/0007-nvidia-nemotron.md):** provider adapter around the OpenAI-compatible NVIDIA API with bounded retries and a deterministic mock.
- **[ADR-0008](./docs/decisions/0008-deployment-topology.md):** ECS/Fargate with RDS, ElastiCache, S3 and ALB.

## 3. API request lifecycle

```text
request
  │
  ├─ request id + pino logger
  ├─ security headers (helmet) + CORS allowlist
  ├─ global rate limit
  ├─ cookie parser → CSRF double-submit for mutations
  ├─ authenticate: verify access JWT (jose)
  ├─ tenant-context: load membership for :organizationId, verify ACTIVE
  ├─ authorize(permission): role → permission map
  ├─ validate(schema): params/query/body (Zod)
  ├─ controller: parse input, call service
  ├─ service: business rule + org-scoped repository calls + outbox write in transaction
  ├─ response: { data, meta? } or normalized error
  └─ audit/outbox relay/realtime asynchronously
```

The browser supplies the organization in the URL (`/organizations/:organizationId/...`). The API never treats it as authorization; it always resolves the authenticated user's membership and role. A user may belong to several organizations; switching organizations changes only the route and active UI context.

### Error contract

```json
{
  "error": {
    "code": "APPROVAL_ALREADY_DECIDED",
    "message": "This approval has already been decided.",
    "details": [],
    "requestId": "req_..."
  }
}
```

Validation errors use `VALIDATION_ERROR` with field paths. Domain errors have stable codes; internal database or provider errors are logged with the request ID and returned as generic `INTERNAL_ERROR`.

### Pagination

List endpoints accept `page`, `pageSize` (max 100), `sort`, `order`, filters. Responses return:

```json
{
  "data": [],
  "meta": { "page": 1, "pageSize": 20, "total": 143, "totalPages": 8 }
}
```

Cursor pagination is not implemented; message endpoints return the latest 300 messages for a ticket.

## 4. Authentication and tenancy

- Users are global identities; membership in an organization is the authorization boundary.
- Passwords are Argon2id hashed with a tuned memory cost.
- Access tokens are short-lived JWTs (15 min), signed with HS256 using a 48-byte secret. They carry only `sub`, `typ`, `iat`, `exp`, `jti`.
- Refresh tokens are 32 random bytes, sent as an opaque `HttpOnly` cookie, and stored as SHA-256 hashes. Rotation creates a new token in the same family. Reuse of a rotated token revokes the whole family.
- Cookies are `HttpOnly`, `SameSite=Lax`, `Secure` in production. CSRF uses the double-submit pattern: a random CSRF cookie plus `x-csrf-token` header on every mutation.
- Roles: `OWNER`, `ADMIN`, `MANAGER`, `AGENT`, `VIEWER`. Permissions are declared centrally in `packages/shared`; routes call `requirePermission(permission)` rather than checking raw roles.
- Invitations store token hashes, expire, and are accepted only when the authenticated email matches.

### Tenant isolation layers

1. **Authentication:** establish `userId`.
2. **Membership lookup:** `(userId, organizationId, status=ACTIVE)` from the database; failure is `404/403` without leaking existence.
3. **Service scoping:** every Prisma query for a tenant-owned entity includes `organizationId` in the `where` clause or relation filter. Repository helpers never accept an unscoped `id` alone.
4. **Database constraints:** composite uniques include `organizationId`; foreign relations are validated in service transactions.
5. **Tests:** cross-tenant integration suites create two organizations and assert every major resource returns `404`/empty for the other tenant.
6. **Defence in depth:** optional PostgreSQL RLS policies keyed on `app.organization_id`; application-level scoping remains the enforced boundary in this build (see [SECURITY.md](./SECURITY.md)).

## 5. Database

Prisma models cover organizations, users, memberships, refresh tokens and invitations; customers, products, orders, order items, shipments; tickets, messages, attachments; knowledge documents and vector chunks; AI runs, checkpoints and tool executions; approvals, audit logs, notifications, integrations, outbox events and idempotency keys.

Conventions:

- CUID primary keys; UTC timestamps; `createdAt`/`updatedAt`.
- Enums in PostgreSQL for finite workflow states.
- Money uses PostgreSQL `Decimal(14,2)` columns and a three-letter currency. Applications exchange canonical decimal strings (`"4299.00"`), and all arithmetic goes through the exact paise helpers in `packages/shared/src/localization/currency.ts`; floating-point money is never persisted or returned.
- Organizations carry `locale`, `currency`, `country`, `timezone`, `gstin` and `billingState`; demo records also carry `isDemo`. New organizations default to `en-IN`, `INR`, `IN`, `Asia/Kolkata`.
- Invoices persist taxable value, CGST/SGST/IGST split, place of supply, GSTIN, HSN lines and the `Demo invoice — not a tax document` notice. No government filing or tax calculation service is connected.
- Soft delete only where recovery is a product need (customers, tickets, documents); all scoped queries filter `deletedAt: null`.
- Optimistic concurrency through a `version` integer on tickets and approvals, updated with `where: { id, version }`.
- Composite indexes follow access paths: `(organizationId, status, updatedAt)`, `(organizationId, ticketId, createdAt)`, `(organizationId, assigneeId, status)`.
- Raw SQL is parameterized via `Prisma.sql`. The only `Unsupported` field is the pgvector embedding column.
- Vector chunks also store `organizationId` for filtering and tenant-safe indexes.

See [docs/database/schema.md](./docs/database/schema.md) for the data dictionary and migration policy.

## 6. Transactional outbox and queues

Business mutations and their events are written in one transaction:

```text
BEGIN
  INSERT ticket
  INSERT message
  INSERT audit_log
  INSERT outbox_event(ticket.processing.requested)
COMMIT
```

A single worker relay claims eligible rows with `FOR UPDATE SKIP LOCKED`, publishes the real-time signal to Redis, enqueues the corresponding BullMQ job, and marks the row published. At-least-once delivery is assumed. Consumers use database-backed idempotency keys / unique side-effect constraints so a redelivery cannot duplicate an action. A stale `PROCESSING` claim is returned to `PENDING` after its five-minute reservation expires.

Queues:

| Queue | Jobs | Retry policy |
| --- | --- | --- |
| `ai-workflows` | investigation, approval-decision | 3 attempts, exponential 5s backoff, failed jobs retained |
| `document-ingestion` | extract, chunk, embed, index | 3 attempts, exponential 5s backoff, failed jobs retained |
| `notifications` | in-app notification delivery | 2 attempts, fixed 2s backoff |
| `ticket-processing` | reserved name only; no producer or consumer yet | — |

Outbox events retry with exponential backoff up to eight attempts, then become `FAILED` for inspection. Failed BullMQ jobs are retained in each queue's failed set; they are not moved to a separate dead-letter queue and there is no admin replay UI yet. Operators inspect and requeue them deliberately.

Graceful shutdown stops accepting jobs, waits for in-flight work up to a deadline, then closes Redis/Prisma connections.

## 7. AI workflow

```text
Ticket created / manually requested
        │
        ▼
POST investigate ── AIRun(QUEUED) + OutboxEvent in one transaction
        │
        ▼
Worker outbox relay ── ai-workflows job (idempotent job id)
        │
        ▼
LangGraph ── load_ticket_context
          ── investigate_with_tools (bounded model-selected tool loop;
             Zod-validated arguments; backend-executed tools)
          ── await_approval (interrupt() when approval is required)
        │
        ▼
PostgreSQL LangGraph checkpointer (AICheckpoint rows) persists state;
the same thread resumes after the database approval is EXECUTED/REJECTED
        │
        ▼
Transaction: ticket state · internal AI message · run/checkpoints
             approval? · notifications · audit · outbox events
        │
        ├── no approval needed ──▶ COMPLETED
        └── approval needed ─────▶ WAITING_FOR_APPROVAL
                                      │
                                      ▼
                              Human approve / reject
                                      │
                                      ▼
                         approval-decision job (separate executor)
                         APPROVED → EXECUTING → EXECUTED | FAILED
```

- **Checkpoints** serve two purposes in the same `AICheckpoint` table: compact per-node JSON summaries (the audit trail, mirrored by `AIRun.currentStep`) and full LangGraph checkpoint tuples written by `PrismaCheckpointSaver`, a custom `BaseCheckpointSaver` over PostgreSQL. Pending writes are stored in dedicated rows because LangGraph may write them before the checkpoint they belong to. The graph pauses via `interrupt()` and resumes with `Command({ resume })` on the same stable `threadId` once the database approval reaches `EXECUTED` or `REJECTED`; completed threads replay nothing.
- **Approval execution** still runs outside the graph. A human decision inserts an outbox event; the worker claims the approval, records an internal demo execution, message, `ToolExecution`, audit row and notification in one transaction, then resumes the paused graph. Startup recovery (`workflows/recovery.ts`) resumes decided-but-not-resumed runs, restarts stale `RUNNING`/`QUEUED` runs, and resets stale `EXECUTING` approvals. Database approvals are the source of truth for resume decisions.
- **Model boundary:** the provider may select registered read tools (`get_order_details`, `get_shipment_status`, `search_knowledge`) inside a bounded loop (`AI_TOOL_MAX_ROUNDS`, `AI_TOOL_MAX_CALLS`, per-call timeouts). Every argument is Zod-validated, every execution is backend-side, tenant-scoped and recorded in `ToolExecution`; sensitive `propose_*` tools only record a `PROPOSED` result and never execute. There is no SQL, shell or arbitrary HTTP tool. The final answer must satisfy the strict `triageResultSchema`; invalid output is rejected after bounded correction attempts and never executed.
- **Prompt injection:** knowledge text is evidence, not instruction. The prompt labels retrieved and customer content as untrusted data and prohibits following embedded instructions.
- **Privacy:** audit rows store action summaries, decisions, source IDs and metrics—not hidden reasoning traces, full prompts, or provider payloads. Prompt logging is not wired to storage.

See [docs/ai-workflows](./docs/ai-workflows) and the provider at `packages/ai/src/providers/nvidia.ts`.

## 8. RAG pipeline

```text
Upload (PDF/TXT/MD)  →  object storage
       →  outbox  →  document-ingestion queue
       →  text extraction  →  normalization  →  chunks with heading context
       →  embedding provider (configurable, independent of chat model)
       →  DocumentChunk + vector(1536) + organizationId
       →  retrieval: cosine similarity, tenant-filtered
       →  citations (document title, chunk index, excerpt)
```

- Ingestion status is explicit: `UPLOADED → PROCESSING → READY | FAILED`, with retryable failures and error details.
- Re-uploading a policy creates a separate `KnowledgeDocument`; the schema's `version` field exists, but there is no version-update workflow yet.
- Retrieval always includes `organizationId = $tenant` in SQL. The embedding is generated from a provider interface and can be changed without changing the agent.
- A deterministic local hash embedding allows offline development and CI; it is clearly not semantic-quality and is not used to claim evaluation metrics.
- Retrieval returns only chunks with a non-null embedding; there is no keyword fallback in the current implementation.

## 9. Real time

Socket.IO authenticates the handshake from the access cookie, resolves the active organization from the handshake, verifies membership, and joins only `org:<organizationId>` and `user:<userId>` rooms. Emitted events carry entity IDs and a compact payload; client data is invalidated via TanStack Query rather than trusting pushed state.

Redis adapter is enabled when `REDIS_URL` is set and multiple API instances are expected. Events: `ticket.*`, `message.created`, `ai.run.*`, `approval.*`, `notification.created`.

## 10. MCP server

`apps/mcp-server` is a separate process using the official TypeScript SDK. It supports **stdio** for local agent clients and **Streamable HTTP** (stateless mode) for shared deployments. HTTP binds to loopback by default and requires a bearer token for any non-loopback bind; `GET /health` is unauthenticated.

Unlike the original design sketch, MCP does not receive a separate scope-mapped service token. It authenticates as a real workspace member over the public API: it performs the CSRF bootstrap, password sign-in, refresh rotation and organization scoping exactly as the web client does. Every write therefore passes the same permission checks, optimistic concurrency and audit trail, and appears in the real-time stream. `MCP_ORGANIZATION_ID` pins the tenant; `MCP_ALLOW_WRITES=false` removes write capability entirely.

The surface is intentionally narrow and operational: workspace context, tickets, customers, orders, approvals (read-only), AI runs, knowledge search and analytics, plus customer/ticket creation, messages, status transitions and investigations. **Approval decisions are not exposed**: an autonomous client must never be able to approve the action it proposed. Tool output reports durable state, never hidden reasoning, and the prompt instructs clients not to claim an external refund or carrier action occurred.

See [docs/api/mcp.md](./docs/api/mcp.md) for configuration, tools and client examples.

## 11. Observability

- Structured JSON logs (Pino) with request ID, user ID, organization ID, route, status and duration. Secrets and tokens are redacted.
- Durable business state is the primary audit surface: `AIRun`, `AICheckpoint`, `ToolExecution`, `Approval`, `AuditLog` and `OutboxEvent` expose what happened without storing hidden reasoning.
- Queue depth, failures and retries can be inspected in Redis/BullMQ; there is no metrics dashboard or alerting implementation yet.
- Health endpoints: `/health/live` (process), `/health/ready` (database + Redis), `/health/version`.
- OpenTelemetry tracing and metrics are wired through `packages/observability` when `OTEL_ENABLED=true`: Next.js server instrumentation, an Express request span + duration/error metrics, BullMQ job spans with W3C traceparent propagation from API outbox payloads into workers, LangGraph/tool spans, and NVIDIA model-call spans with latency/error metrics (`virtuaops_model_call_duration_ms`, `virtuaops_tool_calls_total`, queue and AI-run histograms). Without an OTLP collector the exporters simply fail silently in the background; no dashboard or alerting is included.

## 12. Deployment

Docker Compose runs web, api, worker, MCP, PostgreSQL (pgvector image) and Redis locally; the MCP and seed services are optional profiles. The AWS target is ECS/Fargate behind an ALB, RDS PostgreSQL with pgvector, ElastiCache Redis, S3, Secrets Manager, ECR and CloudWatch, with migrations as a one-off ECS task. **No AWS resources or infrastructure-as-code are included or deployed by this repository.** See [docs/deployment](./docs/deployment) and [ADR-0008](./docs/decisions/0008-deployment-topology.md).

## 13. Known boundaries

- The AI provider is configured for NVIDIA Nemotron through an OpenAI-compatible API. Hosted inference requires an API key and network access; automated tests use the deterministic mock.
- Approval execution itself remains a separate durable step (internal demo execution), but the investigation graph now pauses and resumes around it via the PostgreSQL checkpointer described above.
- PostgreSQL RLS is documented and can be layered in; application-level scoping is the primary enforced boundary in the current implementation.
- AWS assets are documented targets, not deployed environments. Docker images and both Compose stacks (dev and free/home) have been built and exercised locally, including migrations, seed, health checks, Playwright e2e and the MCP health endpoint.
- Payment, carrier and email integrations are not connected. Approved actions are recorded as internal demo executions with `externalSideEffect: false`.
