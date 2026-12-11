# Changelog

All notable changes to VirtuaOps are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-11

### Added

- Model-selected tool calling: NVIDIA and mock providers implement OpenAI-style `chatWithTools`; the worker runs a bounded tool loop (`AI_TOOL_MAX_ROUNDS`/`AI_TOOL_MAX_CALLS`, per-call timeouts) over registered tenant-scoped business tools (`get_order_details`, `get_shipment_status`, `search_knowledge`, plus approval-gated `propose_refund`/`propose_reshipment`). Arguments are Zod-validated, executions are backend-side and recorded in `ToolExecution` with idempotency keys; there is no SQL/shell/arbitrary-HTTP tool. Opt-in live NVIDIA tests (`RUN_LIVE_NVIDIA_TESTS=1`) passed 3/3 contract probes on 2026-12-10.
- Durable LangGraph workflows: `PrismaCheckpointSaver` persists checkpoint tuples and pending writes to PostgreSQL (`AICheckpoint`), the graph pauses with `interrupt()` for approval and resumes on the same thread after the database approval is executed/rejected, and startup recovery resumes/restarts stale runs and resets stale approval claims.
- OpenTelemetry tracing/metrics via `packages/observability` (Next.js instrumentation, Express spans/metrics, BullMQ job spans with traceparent propagation through outbox payloads, LangGraph/tool spans, NVIDIA model-call metrics), disabled unless `OTEL_ENABLED=true`.
- Playwright e2e suite (login, organization switching, ticket creation with AI investigation, approval flow, knowledge upload, ticket resolution, INR display) and a k6 ticket-API load smoke script; both exercised against the local Docker stack.
- pnpm monorepo with shared TypeScript, formatting, linting, commit hooks and CI.
- Typed configuration package with environment validation.
- PostgreSQL 17 + pgvector domain schema, migrations and realistic demo seed.
- Express 5 API with structured logging, security middleware, CSRF, rate limits and health checks.
- Multi-tenant authentication: Argon2id passwords, short-lived access JWT, hashed rotating refresh tokens with reuse detection.
- Organizations, memberships, RBAC, invitations and tenant-isolation integration tests.
- Customers, products, orders, shipments, tickets, assignments, messages and audit trail.
- Next.js 16 workspace with the VirtuaOps design system, ticket workspace, approvals, AI ledger, knowledge, analytics, team, settings and audit screens.
- Knowledge ingestion for PDF/TXT/Markdown, chunking, embeddings and tenant-filtered pgvector retrieval with citations.
- NVIDIA Nemotron provider adapter with timeout, retry, rate-limit handling, strict Zod output validation and a deterministic mock provider.
- Durable approval workflow with evidence, optimistic decisions, an independent executor and honest internal-only execution results.
- BullMQ workers, transactional outbox with stale-claim recovery, retries/backoff, idempotency keys and graceful shutdown.
- MCP server over stdio and Streamable HTTP with 18 operational tools, ticket/approval resources, a triage prompt, bearer auth, read-only mode and live API verification.
- Socket.IO organization rooms, Redis adapter support and TanStack Query invalidation.
- Docker image and Compose definitions for web, API, worker, migrations and optional MCP/seed profiles.
- Architecture, database, AI workflow, MCP, deployment and operations documentation.
- India-first localization: `en-IN`, INR with exact decimal money, `Asia/Kolkata` dates, `+91` phones, six-digit PIN codes, Indian addresses and GST-aware invoice fields.
- Three fictional Indian demo workspaces — Narmada Home & Living, Deccan Pantry and Kaveri Organics — with eight employees, 26 customers, 24 products, 30 orders, 49 tickets and 18 knowledge documents.
- Simulated Indian payment methods and courier records with `DEMO-` GSTIN, payment and tracking references, plus a `Demo invoice — not a tax document` notice.
- Shared localization utilities (`packages/shared/src/localization`) used by the API, worker, web app and seed, with unit and seed-data tests.

### Fixed

- The NVIDIA retry helper no longer rewrites a final retryable HTTP failure (e.g. 429) into a generic `PROVIDER_UNAVAILABLE`; provider code/status are preserved.
- Ticket and approval views no longer crash when a queued AI run has no model yet (`model.replace` on null).
- API CORS now allows the WebFlow `traceparent` header so browser-originated tracing headers are not blocked by preflight.
- Approval-threshold handling now uses the organization's configured decimal amount instead of a hard-coded minor-unit cap, so small refunds are not clamped and each demo workspace can set its own limit.
- Database scripts now load the repository-root `.env`, so the documented `pnpm db:*` commands work from a clean checkout.
- The outbox relay recovers claims left `PROCESSING` by a crashed worker instead of leaving them stuck indefinitely.
- The MCP configuration accepts an empty `MCP_API_TOKEN` placeholder on loopback while still requiring a strong token for exposed binds.

### Changed

- The demo workspace is now India-first: INR replaces USD, `en-IN` replaces the previous US formatting, and demo data uses Indian organizations, employees and customers. This is a replacement of the original American demo dataset, not a relabeling of existing currency values.
- Money storage moved from integer minor units to PostgreSQL `Decimal(14,2)`; the migration converts existing integer amounts at the documented 100:1 minor-unit ratio and returns decimal strings from the API.
- AI triage proposals, approval amounts and organization thresholds now use decimal-string `amount` and `approvalThreshold` values with INR.
- The MCP server authenticates as a real member through the public API rather than using a scope-mapped service token.
- README, architecture and roadmap now distinguish verified behavior, authored-but-untested Docker paths and planned work.

### Security

- CSRF double-submit protection, rate limits, Argon2id passwords, hashed refresh tokens, membership-scoped tenant access, validated AI output and human approval for sensitive operations.
- MCP approval decisions are intentionally unavailable; HTTP binds require a bearer token outside loopback.
- No inference key reaches the browser. Prompts and hidden reasoning are not persisted.

### Known limitations

- AWS is a documented target; no infrastructure code or deployed resources exist. Docker images and both Compose stacks have been built and exercised locally.
- Payment, carrier and email providers are not connected; approved actions are internal demo executions with `externalSideEffect: false`.
- OpenTelemetry exporters are wired but no collector, dashboard or alerting is deployed; browser-originated calls carry a minted traceparent rather than a full browser trace.
- Live NVIDIA probes verify contract/connectivity only; there is no recorded evaluation set or quality benchmark.
- There is no admin replay UI for failed runs/outbox events (startup recovery covers stale runs and approval claims).
