# ADR-0004: Tenant isolation through membership-scoped queries

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Every organization must be unable to read or mutate another organization's customers, tickets, orders, knowledge and approvals. A client-provided organization ID cannot be trusted.

## Decision

Resolve the authenticated user's `ACTIVE` membership for the route organization before any handler runs. Pass a tenant context into services and include `organizationId` in every tenant query. Repository methods never accept a bare entity ID. Composite indexes and uniqueness constraints include the organization. Cross-tenant integration tests are mandatory.

PostgreSQL RLS is designed as an additional layer: policies compare row `organization_id` with `current_setting('app.organization_id')`, set inside the same transaction. Application-level scoping remains primary because Prisma connection pooling makes session-scoped policies subtle.

## Consequences

- Authorization is explicit and testable.
- A missing organization filter is a code-review and test failure.
- RLS provides protection against a missed filter once fully enabled, at the cost of transactional complexity.
