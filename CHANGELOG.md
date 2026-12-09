# Changelog

All notable changes to VirtuaOps are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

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

- Docker images and Compose have not been executed because Docker is unavailable in the development environment.
- AWS is a documented target; no infrastructure code or deployed resources exist.
- The LangGraph workflow persists checkpoints in `AICheckpoint` but does not use a LangGraph checkpointer or resume the graph after approval.
- Payment, carrier and email providers are not connected; approved actions are internal demo executions with `externalSideEffect: false`.
- OpenTelemetry, Playwright and k6 are not implemented yet.
- There is no admin replay UI or automatic stale-run reaper.
