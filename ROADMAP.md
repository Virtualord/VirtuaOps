# VirtuaOps Roadmap

Status legend: `[x]` implemented and verified · `[~]` implemented but pending verification · `[ ]` planned.

## Phase 0 — Foundation

- [ ] Repository identity, README, architecture and design direction
- [ ] SECURITY, API, contributing and decision records
- [ ] Conventional Commits, commitlint, Husky, PR template, CI skeleton
- [ ] Environment template with no secrets

## Phase 1 — Monorepo and infrastructure

- [ ] pnpm workspace and shared TypeScript config
- [ ] Next.js 16 web application
- [ ] Express 5 API with security middleware and health endpoints
- [ ] Prisma schema and local PostgreSQL + pgvector
- [ ] Redis and BullMQ worker foundation
- [ ] Docker Compose dev stack
- [ ] CI: format, lint, typecheck, test, build

## Phase 2 — Authentication and multi-tenancy

- [ ] Argon2id registration and login
- [ ] Access JWT and rotating refresh cookies
- [ ] CSRF protection and rate limits
- [ ] Organizations, memberships, RBAC
- [ ] Invitations
- [ ] Tenant isolation integration tests

## Phase 3 — Core operations

- [ ] Customers, products, orders, shipments
- [ ] Tickets, assignments, conversations, internal notes
- [ ] Audit log and activity
- [ ] Dashboard/inbox/workspace API and seed data

## Phase 4 — Premium frontend

- [ ] Design tokens and shadcn-style primitives
- [ ] Application shell, rail and workspace header
- [ ] Dashboard, ticket inbox and ticket workspace
- [ ] Customers, orders and shipment views
- [ ] Team, knowledge, analytics and settings screens
- [ ] Responsive, keyboard and reduced-motion QA

## Phase 5 — RAG knowledge engine

- [ ] Upload to local/S3 storage
- [ ] PDF/TXT/Markdown extraction
- [ ] Chunking and embedding pipeline
- [ ] pgvector retrieval with tenant filtering
- [ ] Source attribution and ingestion state

## Phase 6 — AI agents

- [ ] NVIDIA Nemotron provider and deterministic mock
- [ ] LangGraph stateful investigation workflow
- [ ] Zod-validated business tool registry
- [ ] Persisted runs and checkpoints
- [ ] AI execution center UI

## Phase 7 — Human approval

- [ ] Durable approvals with optimistic transitions
- [ ] Workflow pause/resume via approval
- [ ] Independent executor and idempotency
- [ ] Approval center with evidence and history

## Phase 8 — Distributed processing

- [ ] Transactional outbox publisher
- [ ] BullMQ workers, retries, backoff, dead-letter
- [ ] Idempotency keys and graceful shutdown
- [ ] Admin/replay visibility

## Phase 9 — MCP and real time

- [ ] Tenant-aware MCP Streamable HTTP server
- [ ] Socket.IO authenticated org rooms
- [ ] Redis adapter support
- [ ] Notification center

## Phase 10 — Production quality

- [ ] OpenTelemetry traces and metrics
- [ ] Full unit/integration/E2E/evaluation suites
- [ ] k6 performance scenarios
- [ ] AWS ECS infrastructure and deployment docs
- [ ] Accessibility and visual QA evidence
- [ ] Changelog and verified release tag

## Explicit non-goals for the portfolio release

- Billing/payment processing.
- Email/SMS delivery infrastructure beyond provider interfaces and in-app fallback.
- Training or fine-tuning custom models.
- Unattended autonomous refunds without approval.
- Multi-region active-active consistency.

## Next steps

1. Complete verification of the core support workflow.
2. Add RLS policies and cross-tenant test matrix.
3. Expand AI evaluation from deterministic scenarios to recorded provider responses.
4. Build and exercise the AWS deployment workflow with the user's explicit approval.
