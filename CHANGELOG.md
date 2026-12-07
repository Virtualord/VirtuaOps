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

### Fixed

- Approval-threshold handling no longer clamps small refunds; the seeded organization threshold is consistently $100.
- Database scripts now load the repository-root `.env`, so the documented `pnpm db:*` commands work from a clean checkout.
- The outbox relay recovers claims left `PROCESSING` by a crashed worker instead of leaving them stuck indefinitely.
- The MCP configuration accepts an empty `MCP_API_TOKEN` placeholder on loopback while still requiring a strong token for exposed binds.

### Changed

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
