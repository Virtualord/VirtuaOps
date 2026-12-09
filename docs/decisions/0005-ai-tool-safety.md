# ADR-0005: Treat model output as untrusted input

- **Status:** Accepted policy; general model-invoked tool registry not implemented
- **Date:** 2026-12-06

## Context

LLMs can hallucinate arguments, be manipulated by retrieved text, or call tools with plausible-looking but unauthorized identifiers. Sensitive operations such as refunds must not be executed solely because a model requested them.

## Decision

The current investigation does **not** expose a model-selected business tool loop. Server code loads tenant-scoped ticket, order, shipment and policy context, and the model must return the strict `triageResultSchema` object. The response is validated with Zod before any state change. Sensitive actions become durable approvals and are executed later by a separate server-side executor.

If model-invoked tools are added, only a curated registry may be used. Each tool must:

1. Parse arguments with a strict Zod schema.
2. Re-establish the organization and permission context on the server.
3. Validate entity relationships and business rules.
4. Write an audit entry.
5. Delegate sensitive effects to the approval system.

Model-supplied organization IDs must be ignored. Sensitive tools must return a proposal/approval request rather than executing. No tool may read across tenants. Tool outputs must be structured and bounded.

The external MCP surface follows the same principle: it is curated, acts as a real workspace member through the public API, inherits the API's authorization and audit trail, and deliberately excludes approval decisions.

## Consequences

- The model is an advisor, not an authority.
- The shipped triage workflow validates one structured object rather than executing model-chosen tools.
- Some operations require two steps (proposal + approval), which is intentional.
- The registry policy above is the contract to follow before adding model-invoked business tools.
