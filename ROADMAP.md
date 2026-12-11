# VirtuaOps Roadmap

Status legend: `[x]` implemented and verified · `[~]` implemented or authored, but not fully verified · `[ ]` planned.

Verified means exercised in this environment: API integration tests with PostgreSQL/Redis, worker tests, MCP unit tests, Docker Compose stacks (dev + free/home) with migrations/seed/health checks, Playwright e2e against the Docker stack, a k6 smoke run via Docker, and opt-in live NVIDIA contract probes.

## Phase 0 — Foundation

- [x] Repository identity, README, architecture and design direction
- [x] SECURITY, API, contributing and decision records
- [x] Conventional Commits, commitlint, Husky, PR template, CI
- [x] Environment template with no secrets

## Phase 1 — Monorepo and infrastructure

- [x] pnpm workspace and shared TypeScript config
- [x] Next.js 16 web application
- [x] Express 5 API with security middleware and health endpoints
- [x] Prisma schema and local PostgreSQL + pgvector
- [x] Redis and BullMQ worker foundation
- [x] Docker images and Compose stacks — built and exercised locally (dev + free/home): migrations, seed, health checks, MCP health, Playwright e2e
- [x] CI: format, lint, typecheck, test, build

## Phase 2 — Authentication and multi-tenancy

- [x] Argon2id registration and login
- [x] Access JWT and rotating refresh cookies with reuse detection
- [x] CSRF protection and rate limits
- [x] Organizations, memberships, RBAC
- [x] Invitations
- [x] Tenant isolation integration tests

## Phase 3 — Core operations

- [x] Customers, products, orders, shipments
- [x] Tickets, assignments, conversations, internal notes
- [x] Audit log and activity
- [x] Dashboard/inbox/workspace API and seed data

## Phase 4 — Premium frontend

- [x] Design tokens and shadcn-style primitives
- [x] Application shell, rail and workspace header
- [x] Dashboard, ticket inbox and ticket workspace
- [x] Customers, orders and shipment views
- [x] Team, knowledge, analytics and settings screens
- [~] Responsive, keyboard and reduced-motion QA — implemented, but not exhaustively audited on real devices

## Phase 5 — RAG knowledge engine

- [x] Upload to local storage; S3 driver implemented but not exercised against AWS
- [x] PDF/TXT/Markdown extraction
- [x] Chunking and embedding pipeline
- [x] pgvector retrieval with tenant filtering
- [x] Source attribution and ingestion state

## Phase 6 — AI agents

- [x] NVIDIA Nemotron provider (tool calling) and deterministic mock; live probes passed 3/3 on 2026-12-10 (opt-in suite, contract-level only — not a quality benchmark)
- [x] LangGraph investigation workflow with a PostgreSQL checkpointer (`PrismaCheckpointSaver`), `interrupt()` approval pause and resume on the same thread
- [x] Model-invoked business tool registry — bounded loop with Zod-validated arguments, backend tenant authorization, structured results, approval-gated sensitive tools and `ToolExecution` logging
- [x] Zod-validated triage output
- [x] Persisted runs and checkpoints
- [x] AI execution center UI

## Phase 7 — Human approval

- [x] Durable approvals with optimistic transitions
- [x] Durable pause — the graph interrupts at `await_approval`, persists state in PostgreSQL, and resumes after the database approval is executed or rejected (duplicate-safe)
- [x] Independent executor, idempotency and execution history
- [x] Approval center with evidence and history
- [x] External side effects honestly recorded as internal demo actions

## Phase 8 — Distributed processing

- [x] Transactional outbox publisher with stale-claim recovery
- [x] BullMQ workers, retries, backoff, failed-job retention
- [x] Idempotency keys and graceful shutdown
- [ ] Admin/replay UI for failed queues and outbox events

## Phase 9 — MCP and real time

- [x] Tenant-aware MCP server over stdio and Streamable HTTP
- [x] Bearer-protected HTTP transport, health endpoint and read-only mode
- [x] MCP tools, resources and triage prompt against the public API
- [x] Socket.IO authenticated organization rooms
- [x] Redis adapter support
- [x] Notification center

## Phase 10 — Production quality

- [x] OpenTelemetry traces and metrics — `packages/observability` wired into Next.js instrumentation, Express, BullMQ workers, LangGraph/tools and the NVIDIA adapter (OTLP exporters; disabled by default)
- [x] Unit and integration tests (Vitest, Supertest)
- [x] Playwright end-to-end suite — 8 flows (login, org switching, ticket creation + AI investigation, approval, knowledge upload, resolution, INR display) passing against the Docker dev stack
- [x] k6 performance scenarios — `scripts/load/tickets.k6.js` smoke/load script executed via the k6 Docker image against the local stack (thresholds passed)
- [~] AWS ECS deployment docs — topology documented, no infrastructure code or deployment
- [~] Accessibility and visual QA — keyboard paths and reduced motion implemented; no formal audit artifact
- [x] Changelog
- [x] Release tag (v0.1.0)

## Phase 11 — India-first localization

- [x] Shared `en-IN` / INR / `Asia/Kolkata` defaults across API, worker, MCP, web and seed
- [x] Exact decimal money contract: PostgreSQL `Decimal`, decimal-string API responses, paise-safe helpers
- [x] Indian digit grouping and lakh/crore analytics formatting
- [x] `+91` phone validation, six-digit PIN codes and Indian postal address formatting
- [x] GST-inclusive pricing, CGST/SGST/IGST split, HSN codes and demo invoice notices
- [x] Simulated Indian payment methods and courier options with `DEMO-` references
- [x] Three fictional Indian demo workspaces, eight employees and Indian customer/order/ticket data
- [x] Idempotent demo seed that resets only known demo organizations
- [ ] Hindi UI translation — locale plumbing is ready; strings are English-only
- [ ] Real payment gateway, GST filing or courier API integration — deliberately out of scope

## Explicit non-goals for the portfolio release

- Billing/payment processing.
- Email/SMS delivery infrastructure beyond in-app notifications and provider interfaces.
- Training or fine-tuning custom models.
- Unattended autonomous refunds without approval.
- Multi-region active-active consistency.

## Known gaps and next steps

1. Add RLS policies and a cross-tenant test matrix as defence in depth.
2. Add an admin replay surface for failed runs/outbox events (startup recovery now covers stale runs/approvals).
3. Record live NVIDIA Nemotron responses and build an evaluation set from them; the mock is not a quality benchmark and the live probes are contract-level only.
4. Add a formal accessibility/visual QA pass on real devices.
5. Add Terraform/CDK and a real deploy job only with explicit approval and a budget.
