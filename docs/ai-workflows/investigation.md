# Ticket investigation workflow

The investigation is a durable chain: `Queued → Running → Waiting for approval → Executed/Failed`, with every observable step persisted. It is not an autonomous executor: a refund, reshipment or customer-facing approval requires a human decision.

## Trigger

`POST /organizations/:id/tickets/:ticketId/investigate` (web “Run investigation”, MCP `investigate_ticket`) checks the tenant, rejects terminal tickets and rejects a second active run. Inside one transaction it:

1. Creates an `AIRun` with status `QUEUED`, a unique `threadId` and `input`.
2. Inserts an `OutboxEvent` (`ai.investigation.requested`).
3. Returns the run immediately.

The worker outbox relay later enqueues a BullMQ job with `jobId = investigation-<runId>`, so retries and duplicate events cannot create duplicate jobs.

## Graph

`apps/worker/src/workflows/investigation-graph.ts` compiles a three-node LangGraph `StateGraph` with a PostgreSQL checkpointer:

```text
START → load_ticket_context → investigate_with_tools → await_approval → END
                                                              │
                                            interrupt() ──────┘  (only when approval is required)
```

| Node | Work |
| --- | --- |
| `load_ticket_context` | Loads the ticket (tenant-scoped), customer, linked order/shipment identifiers and the recent conversation |
| `investigate_with_tools` | Runs the bounded model-selected tool loop (below), then validates the final answer against the triage contract with Zod |
| `await_approval` | Ensures the database approval exists exactly once (idempotency key `ai-run:<runId>`), then calls LangGraph `interrupt()`; on resume it returns the approval outcome |

Before the next node runs, the worker writes `AIRun.currentStep` and an `AICheckpoint` summary row (step, thread ID, compact JSON). Independently, `PrismaCheckpointSaver` (`workflows/checkpointer.ts`) persists full LangGraph checkpoint tuples and pending writes to the same table, keyed by the run's stable `threadId`. Pending writes get their own rows because LangGraph can call `putWrites` before `put` for the next checkpoint (verified against a live worker; see the regression test in `checkpointer.spec.ts`).

### Model-selected tools

`investigate_with_tools` calls `runModelToolLoop` (`workflows/tool-loop.ts`). The model may select registered business tools; a backend executor (`workflows/tools.ts`) validates every argument with a strict Zod schema, enforces tenant scope from the server-side run context (never from model output), applies timeouts and one bounded retry for read tools, and records every execution in `ToolExecution` with an idempotency key derived from run + tool + canonical arguments.

Registered tools:

| Tool | Kind | Behaviour |
| --- | --- | --- |
| `get_order_details` | read | Order details for the ticket order or by order number, tenant-scoped |
| `get_shipment_status` | read | Latest carrier status by order or tracking number, tenant-scoped |
| `search_knowledge` | read | Tenant-filtered pgvector search, returns titled excerpts with scores |
| `propose_refund` | sensitive | Records a `PROPOSED` tool execution and returns `approval_required`; never moves money |
| `propose_reshipment` | sensitive | Records a `PROPOSED` tool execution and returns `approval_required`; never dispatches |

There is deliberately no SQL, shell or arbitrary-HTTP tool. Unknown tool names and invalid arguments are returned to the model as structured tool errors (bounded by `AI_TOOL_MAX_ROUNDS`/`AI_TOOL_MAX_CALLS` and correction attempts), never thrown into execution. The deterministic mock provider implements the same contract for CI; live NVIDIA tests are opt-in (`RUN_LIVE_NVIDIA_TESTS=1`, see `packages/ai/src/nvidia.live.spec.ts`).

The graph state carries `organizationId`, `ticketId`, `runId`, `threadId`, query, context, triage, tool records and approval outcome. The model receives only assembled context and tool results; it never receives database credentials.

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

`POST .../approvals/:approvalId/approve` requires `approvals:decide`, a `PENDING` approval and a matching `version`. It records the decision, audits it and inserts an outbox event. The worker claims the approval (`APPROVED → EXECUTING`), executes an internal demo action, writes a `ToolExecution`, updates the run and ticket, adds a message, notifies the requester and marks the approval `EXECUTED`. It then resumes the paused LangGraph thread with `Command({ resume })`; the resume finalizes the run as `COMPLETED` (`approval_executed`). Duplicate decision jobs are safe: execution is claimed once, and resuming a completed thread is a no-op.

Rejection records the reason (claimed by optimistic version so duplicate jobs cannot double-post), resumes the graph the same way, and finalizes the run as `COMPLETED` (`approval_rejected`). A stale or repeated decision returns `409`.

Startup recovery (`workflows/recovery.ts`) closes the remaining gaps: runs paused with a terminal approval resume from their checkpoint, stale `RUNNING`/`QUEUED` runs restart (tool executions dedupe by idempotency key), and approvals abandoned in `EXECUTING` reset to `APPROVED`.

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
| Worker crash | Startup recovery resumes/restarts stale runs and resets stale `EXECUTING` approvals; BullMQ retries cover transient failures |
| Approval execution | Approval marked `FAILED` with an execution error; no retry loop |

## Cost and latency

A run makes one model turn per tool round (bounded by `AI_TOOL_MAX_ROUNDS`, default 6) plus final-answer corrections, and one embedding query per `search_knowledge` call (local hash embedding by default). The ledger stores token usage, model latency and per-tool latencies. `AI_LOG_PROMPTS=false` in the example environment; prompts are not persisted by default. Live NVIDIA probes (text, structured JSON, tool-calling shape) passed 3/3 on 2026-12-10 via the opt-in live suite; that is a connectivity/contract probe, not a quality evaluation.
