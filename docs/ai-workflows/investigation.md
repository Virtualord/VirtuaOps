# Ticket investigation workflow

The investigation is a durable chain: `Queued → Running → Waiting for approval → Executed/Failed`, with every observable step persisted. It is not an autonomous executor: a refund, reshipment or customer-facing approval requires a human decision.

## Trigger

`POST /organizations/:id/tickets/:ticketId/investigate` (web “Run investigation”, MCP `investigate_ticket`) checks the tenant, rejects terminal tickets and rejects a second active run. Inside one transaction it:

1. Creates an `AIRun` with status `QUEUED`, a unique `threadId` and `input`.
2. Inserts an `OutboxEvent` (`ai.investigation.requested`).
3. Returns the run immediately.

The worker outbox relay later enqueues a BullMQ job with `jobId = investigation-<runId>`, so retries and duplicate events cannot create duplicate jobs.

## Graph

`apps/worker/src/workflows/investigation-graph.ts` compiles a three-node LangGraph `StateGraph`:

```text
START → load_ticket_context → retrieve_policy → analyze_ticket → END
```

| Node | Work |
| --- | --- |
| `load_ticket_context` | Loads the ticket (tenant-scoped), customer, order, items, shipment timeline and up to the recent conversation; builds the retrieval query |
| `retrieve_policy` | Embeds the query, runs tenant-filtered pgvector search, keeps the top five excerpts with document title, chunk index and score |
| `analyze_ticket` | Calls the provider with the triage contract and validates the response with Zod |

Before the next node runs, the worker writes `AIRun.currentStep` and an `AICheckpoint` row (step, thread ID, compact JSON summary). These checkpoints power the AI run ledger in the UI and make a failure auditable. They are VirtuaOps' own persisted checkpoints; the graph itself is not resumed from them.

The graph state carries `organizationId`, `ticketId`, `runId`, `threadId`, query, context and triage. The model receives only the assembled `TriageContext`; it never receives database credentials or a general-purpose SQL tool.

## Triage contract

The provider must return strict JSON validated by `triageResultSchema`:

- `classification`: category, priority, sentiment, confidence, factual summary.
- `analysis`: 1–8 findings, up to 6 risks.
- `recommendation`: action (`NONE`, `SEND_RESPONSE`, `REFUND`, `RESHIPMENT`), `approvalRequired`, nullable `amount` as a decimal string, rationale and customer-ready message.
- `citations`: up to 5 knowledge excerpts.

The NVIDIA adapter retries invalid output twice with a correction message and then fails the run. No partial or unvalidated proposal is written.

## Persisting the outcome

After the graph returns, the worker transactionally:

- Creates an `Approval` when the action is `REFUND`/`RESHIPMENT`, or when the model requires approval for `SEND_RESPONSE`. The approval has a unique `idempotencyKey = ai-run:<runId>`, evidence (policy excerpts + findings), a 72-hour expiry and the proposed action.
- Writes an `INTERNAL` AI message with the proposed customer reply. It is never sent externally by the investigation itself.
- Updates the ticket sentiment, AI summary and status to `WAITING_FOR_APPROVAL` when an approval is open.
- Updates the run to `WAITING_FOR_APPROVAL` or `COMPLETED`, storing classification, retrieval, investigation, proposal and output.
- Creates notifications for the assignee and approvers, and audits the transition.
- Publishes `ai.run.completed` / approval events through the outbox.

If anything fails, the run is marked `FAILED` with a bounded error message; no ticket status or approval is fabricated.

## Human decision

`POST .../approvals/:approvalId/approve` requires `approvals:decide`, a `PENDING` approval and a matching `version`. It records the decision, audits it and inserts an outbox event. The worker claims the approval (`APPROVED → EXECUTING`), executes an internal demo action, writes a `ToolExecution`, updates the run and ticket, adds a message, notifies the requester and marks the approval `EXECUTED`.

Rejection records the reason, marks the run `COMPLETED`, and adds an internal note. A stale or repeated decision returns `409`.

## External effects

No payment, carrier or email provider is configured. Execution results explicitly say:

```json
{
  "status": "EXECUTED",
  "mode": "internal_demo",
  "externalSideEffect": false,
  "description": "Refund ... recorded in the internal ledger. No payment provider is configured, so no money moved."
}
```

The UI and MCP prompts must not describe this as a completed external refund or reshipment.

## Failure handling

| Stage | On failure |
| --- | --- |
| Queue job | BullMQ retries with backoff; duplicate deliveries are guarded by run status |
| Graph node | Run marked `FAILED`, error bounded, checkpoint trail retained |
| Provider timeout/429/5xx | Adapter retries bounded; then a clear provider error |
| Invalid model JSON | Two correction attempts; then `AI_OUTPUT_INVALID` |
| Worker crash | Run remains `RUNNING`; inspect and requeue deliberately (there is no automatic stale-run reaper yet) |
| Approval execution | Approval marked `FAILED` with an execution error; no retry loop |

## Cost and latency

Every run makes one structured completion plus one embedding query (local hash embedding by default). The ledger stores token usage and latency from the provider response. `AI_LOG_PROMPTS=false` in the example environment; prompts are not persisted by default.
