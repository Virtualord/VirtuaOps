# Database schema

PostgreSQL 17 with the `vector` extension is the source of truth. Prisma owns the schema and migrations. All tenant-owned tables carry `organizationId`; indexes lead with it so tenant filters remain selective.

## Entity groups

| Group | Models |
| --- | --- |
| Tenancy and identity | `Organization`, `User`, `Membership`, `RefreshToken`, `Invitation` |
| Support records | `Customer`, `Order`, `OrderItem`, `Product`, `Shipment`, `Ticket`, `Message`, `Attachment` |
| Knowledge and RAG | `KnowledgeDocument`, `DocumentChunk` |
| AI workflow | `AIRun`, `AICheckpoint`, `ToolExecution`, `Approval` |
| Operations | `AuditLog`, `Notification`, `Integration`, `OutboxEvent`, `IdempotencyKey` |

## Tenancy

`Membership` is the authorization join between `User` and `Organization`, with a unique `(organizationId, userId)` constraint and a `Role` (`OWNER`, `ADMIN`, `MANAGER`, `AGENT`, `VIEWER`). The API resolves the role for the URL organization on every tenant request.

Tenant-owned foreign keys are plain IDs. Cross-tenant references are prevented in application code (for example, a ticket's customer must belong to the same organization) and reinforced by composite lookups. PostgreSQL RLS is **not enabled** in the current migration; it is documented as an optional next layer in [SECURITY.md](../../SECURITY.md).

## Tickets and messages

- `Ticket` has a per-organization number allocated from `Organization.ticketSequence` inside a transaction.
- `@@unique([organizationId, number])` makes ticket numbers stable and unique within a tenant.
- `version` is incremented by ticket update routes and checked by clients and MCP before writes.
- `deletedAt` supports soft deletion; list queries exclude deleted rows.
- `Message` distinguishes `PUBLIC` customer-visible messages from `INTERNAL` notes and supports `USER`, `AI` and `SYSTEM` authors.
- Status timestamps (`firstResponseAt`, `resolvedAt`, `closedAt`) support SLA and analytics without recomputing history.

## Knowledge and vectors

`KnowledgeDocument` tracks ingestion state (`UPLOADED`, `PROCESSING`, `READY`, `FAILED`), content hash, chunk count and error. `DocumentChunk` stores `content`, `tokenCount`, metadata and a `vector(1536)` embedding.

The initial migration creates:

```sql
CREATE INDEX "DocumentChunk_embedding_hnsw_idx"
  ON "DocumentChunk" USING hnsw ("embedding" vector_cosine_ops);
```

Retrieval always filters by `organizationId` in SQL and orders by cosine distance. The HNSW index accelerates the vector search; it does not replace tenant filtering. Embedding dimensionality is enforced by the column type and configured in one place (`EMBEDDING_DIMENSIONS=1536`).

## AI runs and approvals

- `AIRun` is the durable ledger: status, current step, thread ID, input, classification, retrieval, investigation, proposal, output and error.
- `AICheckpoint` stores each observable step (`load_ticket_context`, `retrieve_policy`, `analyze_ticket`) with a JSON summary. It is VirtuaOps' own audit checkpoint, not a LangGraph checkpointer.
- `ToolExecution` records tool name, arguments, result, status and idempotency key. Hidden model reasoning is never stored.
- `Approval` stores the proposed action, evidence, risk, expiry, decision and execution result. `idempotencyKey` is unique; a decision is conditional on `PENDING`; `version` protects concurrent decisions.
- Approval execution results record `externalSideEffect: false` in this build because no payment/carrier integration is connected.

## Outbox and idempotency

`OutboxEvent` is written in the same transaction as the business change. The worker claims rows with `FOR UPDATE SKIP LOCKED`, publishes to Redis/BullMQ, and marks `PUBLISHED`; failures retry with exponential backoff up to eight attempts, then become `FAILED`.

`IdempotencyKey` stores a scoped key, request hash, response and expiry for safe client retries. It is unique per `(organizationId, scope, key)`.

## Indexing summary

- Ticket work queues: `(organizationId, status, priority, updatedAt)`, `(organizationId, assigneeId, status)`.
- Conversation reads: `(organizationId, ticketId, createdAt)`.
- Knowledge list: `(organizationId, status, createdAt)`.
- AI ledger: `(organizationId, status, createdAt)`, `(organizationId, ticketId, createdAt)`.
- Approvals: `(organizationId, status, requestedAt)`.
- Audit: `(organizationId, createdAt)`, `(organizationId, entityType, entityId)`.
- Notifications: `(organizationId, userId, readAt, createdAt)`.

## Design constraints

- Money is stored as PostgreSQL `Decimal(14,2)` and exchanged as decimal strings with an ISO currency; no floating point.
- Timestamps are UTC at rest and rendered in the organization timezone.
- JSON columns hold evidence and provider output, not secrets. Prompt bodies are not persisted by default.
- Deletes are soft for customers, tickets and knowledge documents; cascades are reserved for tenancy-owned dependent rows.
