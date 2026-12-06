# ADR-0001: Modular monolith API with separate workers

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

VirtuaOps needs transactional consistency across ticket state, messages, audit entries, approvals and outbox events. It also needs to scale long-running inference, ingestion and third-party integrations independently. A premature microservice split would add distributed transactions, cross-service auth complexity and operational overhead without product value at this stage.

## Decision

Build the HTTP API as a **modular monolith** in Express 5. Modules are isolated by feature (`auth`, `tickets`, `approvals`, etc.) and communicate through explicit service interfaces. Run long-running and bursty work in separate `worker` processes sharing the database and Redis. Add a dedicated MCP server as a separate boundary because external tool clients have a distinct threat model.

## Consequences

- Business writes remain atomic and testable in one process.
- Worker and API can scale independently.
- Module boundaries must be enforced by review and import rules; the codebase could drift into coupling.
- A future extraction of a module is feasible because services and repositories are separated from controllers.
