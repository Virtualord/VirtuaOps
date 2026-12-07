# ADR-0003: BullMQ with a transactional outbox

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Creating a ticket must reliably trigger AI investigation, notifications and real-time updates even if Redis or a worker is temporarily unavailable. Publishing to a queue inside a database transaction is not atomic. Assuming exactly-once delivery is unsafe.

## Decision

Persist domain events in an `OutboxEvent` table inside the same transaction as the business mutation. A worker relay publishes eligible events to BullMQ with `FOR UPDATE SKIP LOCKED` claiming, bounded retries, stale-claim recovery and a `PUBLISHED` marker. Consumers are designed for at-least-once delivery. External side effects use database-enforced idempotency keys and conditional state transitions.

## Consequences

- Business changes are never lost because of a queue outage.
- Duplicates are possible and must be handled by consumers.
- Outbox retention and relay observability require operational attention.
- BullMQ failed jobs are retained in each queue's failed set for inspection. There is no separate dead-letter queue or replay UI yet.
