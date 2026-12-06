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
│ web (SSR)   │     │ api         │◀─────▶│ mcp-server   │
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
                       │ LangGraph    │
                       │ RAG · tools  │
                       └──────┬───────┘
                              │ HTTPS
                              ▼
                 NVIDIA hosted inference (OpenAI-compatible)
```

### Runtime units

| Unit | Responsibility | Scale profile |
| --- | --- | --- |
| `apps/web` | UI, SSR shell, client data fetching | Stateless, CDN/edge friendly |
| `apps/api` | HTTP API, auth, tenant authorization, business writes, Socket.IO gateway, outbox relay | Stateless; scale horizontally behind ALB, Redis adapter for sockets |
| `apps/worker` | BullMQ consumers, AI workflow, retrieval, document extraction/embedding, notifications | Scale by queue depth; no inbound public traffic |
| `apps/mcp-server` | External MCP tools over Streamable HTTP using the internal API/service contracts | Separate auth boundary, low concurrency |
| `packages/database` | Prisma schema, generated client, migrations, seed | Library |
| `packages/shared` | Domain enums, permissions, types, errors, formatting | Library |
| `packages/validation` | Shared Zod request/response schemas | Library |
| `packages/config` | Validated environment loader | Library |

## 2. Design decisions

- **[ADR-0001](./docs/decisions/0001-modular-monolith.md):** modular monolith rather than microservices. Ticket, message, audit and outbox writes must share a transaction.
- **[ADR-0002](./docs/decisions/0002-postgresql-pgvector.md):** PostgreSQL + pgvector instead of a separate vector database. Tenant filtering and relational truth stay in one system.
- **[ADR-0003](./docs/decisions/0003-bullmq-and-outbox.md):** BullMQ for work distribution; transactional outbox for reliable event creation.
- **[ADR-0004](./docs/decisions/0004-tenant-isolation.md):** every query is scoped in application code, membership is verified per request, and RLS is available as defence in depth.
- **[ADR-0005](./docs/decisions/0005-ai-tool-safety.md):** model output is untrusted input. Tools validate with Zod and re-authorize on the server.
- **[ADR-0006](./docs/decisions/0006-approval-workflow.md):** approvals are durable rows; workflow resumption is idempotent.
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

Cursor pagination is used for high-frequency message feeds.

## 4. Authentication and tenancy

- Users are global identities; membership in an organization is the authorization boundary.
- Passwords are Argon2id hashed with a tuned memory cost.
- Access tokens are short-lived JWTs (15 min), signed with HS256 using a 48-byte secret. They carry only `sub`, `typ`, `iat`, `exp`, `jti`.
- Refresh tokens are 32 random bytes, sent as an opaque `HttpOnly` cookie, and stored as SHA-256 hashes. Rotation creates a new token in the same family. Reuse of a rotated token revokes the whole family.
- Cookies are `HttpOnly`, `SameSite=Lax`, `Secure` in production. CSRF uses the double-submit pattern: a random CSRF cookie plus `x-csrf-token` header on every mutation.
- Roles: `OWNER`, `ADMIN`, `MANAGER`, `AGENT`, `VIEWER`. Permissions are declared centrally in `packages/shared`; routes call `authorize(permission)` rather than checking raw roles.
- Invitations store token hashes, expire, and are accepted only when the authenticated email matches.

### Tenant isolation layers

1. **Authentication:** establish `userId`.
2. **Membership lookup:** `(userId, organizationId, status=ACTIVE)` from the database; failure is `404/403` without leaking existence.
3. **Service scoping:** every Prisma query for a tenant-owned entity includes `organizationId` in the `where` clause or relation filter. Repository helpers never accept an unscoped `id` alone.
4. **Database constraints:** composite uniques include `organizationId`; foreign relations are validated in service transactions.
5. **Tests:** cross-tenant integration suites create two organizations and assert every major resource returns `404`/empty for the other tenant.
6. **Defence in depth:** optional PostgreSQL RLS policies keyed on `app.organization_id`; documented in `docs/database/tenant-isolation.md`.

## 5. Database

Prisma models cover organizations, users, memberships, refresh tokens and invitations; customers, products, orders, order items, shipments; tickets, messages, attachments; knowledge documents and vector chunks; AI runs, checkpoints and tool executions; approvals, audit logs, notifications, integrations, outbox events and idempotency keys.

Conventions:

- CUID primary keys; UTC timestamps; `createdAt`/`updatedAt`.
- Enums in PostgreSQL for finite workflow states.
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

A relay in the API/worker claims eligible rows with `FOR UPDATE SKIP LOCKED`, publishes to BullMQ, and marks them published. At-least-once delivery is assumed. Consumers use database-backed idempotency keys / unique side-effect constraints so a redelivery cannot duplicate an external action.

Queues:

| Queue | Jobs | Retry policy |
| --- | --- | --- |
| `ticket-processing` | first response, SLA checks | exponential, 5 attempts |
| `ai-workflows` | start/resume/cancel investigation | exponential, 3 attempts, jitter |
| `document-ingestion` | extract, chunk, embed, index | exponential, 4 attempts |
| `notifications` | in-app / email fan-out | exponential, 5 attempts |
| `analytics` | daily rollups | exponential, 3 attempts |

Failed jobs after retries move to a dead-letter queue (`<queue>:dead`) with the original job ID, attempts, error, and payload. Operators can inspect and replay them with isolated authorization.

Graceful shutdown stops accepting jobs, waits for in-flight work up to a deadline, then closes Redis/Prisma connections.

## 7. AI workflow

```text
Ticket created / manually requested
        │
        ▼
Enqueue ai-workflows { runId, ticketId, organizationId, attempt }
        │
        ▼
LangGraph state ── checkpoint after each node
   classifyTicket
   retrieveKnowledge (tenant-filtered hybrid retrieval)
   investigateOrder (validated read tools)
   analyzeIssue
   proposeResolution
   ┌──────────────────────────┐
   │ approval required?        │
   │  no → generateResponse    │
   │  yes → interrupt          │
   └────────────┬─────────────┘
                │ durable approval record
                ▼
       Human approve / reject
                │
                ▼
    enqueue resume with approvalId
   executeAction (independent server authorization, idempotent)
   generateResponse
   updateTicket
        │
        ▼
   Audit + realtime + notification
```

- **Checkpoints** store serialized workflow state in PostgreSQL by stable `thread_id = ai-run:<id>`.
- **Resumption** is keyed by approval and is safe against duplicate enqueue. Approval transitions use conditional updates (`PENDING → EXECUTING`), so only one executor proceeds.
- **Model boundary:** the provider returns text/tool calls. Structured data is parsed and validated with Zod. Invalid arguments are rejected and retried a bounded number of times with a corrective instruction; they are never executed.
- **Prompt injection:** knowledge text is evidence, not instruction. Node prompts wrap retrieved content in explicit data boundaries and prohibit following embedded instructions.
- **Privacy:** audit rows store action summaries, decisions, source IDs and metrics—not hidden reasoning traces, full prompts, or provider payloads. Optional debug prompt logging is disabled by default and never includes secrets.

See [docs/ai-workflows](./docs/ai-workflows) and the provider at `apps/worker/src/ai/providers/nvidia.provider.ts`.

## 8. RAG pipeline

```text
Upload (PDF/TXT/MD)  →  object storage
       →  outbox  →  document-ingestion queue
       →  text extraction  →  normalization  →  chunks with heading context
       →  embedding provider (configurable, independent of chat model)
       →  DocumentChunk + vector(1536) + organizationId
       →  retrieval: cosine similarity + keyword score + recency, tenant-filtered
       →  citations (document title, chunk index, excerpt)
```

- Ingestion status is explicit: `UPLOADED → PROCESSING → READY | FAILED`, with retryable failures and error details.
- Document updates create a new version; old chunks are removed transactionally when the new version is indexed.
- Retrieval always includes `organizationId = $tenant` in SQL. The embedding is generated from a provider interface and can be changed without changing the agent.
- A deterministic local hash embedding allows offline development and CI; it is clearly not semantic-quality and is not used to claim evaluation metrics.
- Retrieval evaluation scenarios are maintained separately from production seed data.

## 9. Real time

Socket.IO authenticates the handshake from the access cookie, resolves the active organization from the handshake, verifies membership, and joins only `org:<organizationId>` and `user:<userId>` rooms. Emitted events carry entity IDs and a compact payload; client data is invalidated via TanStack Query rather than trusting pushed state.

Redis adapter is enabled when `REDIS_URL` is set and multiple API instances are expected. Events: `ticket.*`, `message.created`, `ai.run.*`, `approval.*`, `notification.created`.

## 10. MCP server

The MCP server is a separate process using the official TypeScript SDK and Streamable HTTP. It exposes a narrow read/write tool surface (`get_ticket`, `get_customer_details`, `get_order_details`, `get_shipment_status`, `search_knowledge_base`, `create_ticket`). Authentication is a bearer token mapped to a user and organization with explicit scopes. All calls re-enter the same authorization and audit services; the MCP layer is not a bypass.

## 11. Observability

- Structured JSON logs (Pino) with request ID, user ID, organization ID, route, status, duration. Secrets and tokens are redacted.
- OpenTelemetry traces across API → BullMQ → worker → provider, with job and workflow attributes. Export is opt-in via OTLP.
- Queue metrics: depth, failures, retries, dead-letter count, job duration.
- Business metrics: AI run completion, approval latency, tool failure rate, retrieval usage, ticket SLA breaches.
- Health endpoints: `/health/live` (process), `/health/ready` (database + Redis), `/health/version`.

## 12. Deployment

Docker Compose runs web, api, worker, MCP, PostgreSQL (pgvector image), Redis, and MinIO locally. AWS uses ECS/Fargate services behind an ALB, RDS PostgreSQL with pgvector, ElastiCache Redis, S3, Secrets Manager, ECR and CloudWatch. Migrations run as a one-off ECS task before service rollout. No cloud resources are created by this repository without explicit authorization. See [docs/deployment](./docs/deployment) and [ADR-0008](./docs/decisions/0008-deployment-topology.md).

## 13. Known boundaries

- The AI provider is configured for NVIDIA Nemotron through an OpenAI-compatible API. Hosted inference requires an API key and network access; automated tests use the deterministic mock.
- PostgreSQL RLS is documented and can be layered in; application-level scoping is the primary enforced boundary in the current implementation.
- AWS assets are production-shaped infrastructure definitions, not deployed environments.
