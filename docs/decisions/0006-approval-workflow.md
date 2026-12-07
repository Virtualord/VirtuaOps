# ADR-0006: Durable approvals and idempotent execution

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

A human approval may wait minutes or days. Workers restart. Approval requests can be opened twice, decisions can be submitted twice, and queue jobs can be delivered more than once. Side effects must be exactly once at the business level.

## Decision

Represent every requested sensitive action as an `Approval` row with status `PENDING`, structured proposed action, evidence, requestor and expiry. The AI workflow records checkpoints and transitions the run to `WAITING_FOR_APPROVAL`, then finishes. The LangGraph graph is **not** paused or resumed; it has no persisted LangGraph checkpointer.

A decision endpoint performs a conditional update from `PENDING` to `APPROVED` or `REJECTED`, writes an audit record, and inserts an outbox event. The worker enqueues a separate `approval-decision` job keyed by approval ID.

Execution transitions `APPROVED → EXECUTING → EXECUTED | FAILED`, guarded by the current status and a unique execution idempotency key. The executor runs outside the investigation graph and records an internal demo action, message, `ToolExecution`, run output and notification in one transaction.

## Consequences

- Approvals survive restarts and can be audited.
- Retries cannot duplicate the recorded execution.
- Approval expiry and cancellation need scheduled handling; expiry is stored but not swept automatically.
- The UI can show a trustworthy execution history.
- Resuming the original graph would be a separate feature and is not claimed here.
