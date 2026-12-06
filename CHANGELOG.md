# Changelog

All notable changes to VirtuaOps are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and releases use [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Project identity, design direction, architecture, security posture and decision records.
- pnpm monorepo foundation.
- Typed configuration package and environment validation.
- PostgreSQL 17 + pgvector domain schema and seed data.
- Express 5 API foundation with structured logging, security middleware and health checks.
- Next.js 16 application shell with the VirtuaOps design system.
- Multi-tenant authentication, rotating refresh sessions and RBAC.
- Support operations: customers, orders, shipments, tickets, messages, audit.
- Knowledge ingestion, retrieval and citations.
- NVIDIA Nemotron provider adapter with deterministic development provider.
- Durable approval workflow and execution history.
- BullMQ workers, transactional outbox, idempotency and dead-letter handling.
- Tenant-aware MCP server and authenticated real-time updates.
- Dashboard, ticket workspace, approval center, AI execution center and operational settings.

### Security

- CSRF double-submit protection, rate limits, Argon2id passwords, hashed refresh tokens, membership-scoped tenant access, validated AI tools and human approval for sensitive operations.

[Unreleased]: https://example.invalid/virtuaops/compare/main...HEAD
