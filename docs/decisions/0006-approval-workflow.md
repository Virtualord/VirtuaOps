# ADR-0006: Durable approvals and resumable workflows

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

A human approval may wait minutes or days. Workers restart. Approval requests can be opened twice, decisions can be submitted twice, and queue jobs can be delivered more than once. Side effects must be exactly once at the business level.

## Decision

Represent every requested sensitive action as an `Approval` row with status `PENDING`, structured proposed action, evidence, requestor and expiry. The AI workflow records a checkpoint and transitions to `WAITING_FOR_APPROVAL`. A decision endpoint performs a conditional update from `PENDING` to `APPROVED` or `REJECTED`, writes an audit record, and enqueues a resume job keyed by approval ID.

Execution separately transitions `APPROVED → EXECUTING → EXECUTED | FAILED`, guarded by the current status and a unique idempotency key. The executor independently re-checks permission, tenant and business rules.

## Consequences

- Approvals survive restarts and can be audited.
- Retries cannot duplicate the effect.
- Approval expiry and cancellation need scheduled handling.
- The UI can show a trustworthy execution history.
