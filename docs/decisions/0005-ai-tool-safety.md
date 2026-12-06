# ADR-0005: Treat model output as untrusted input

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

LLMs can hallucinate arguments, be manipulated by retrieved text, or call tools with plausible-looking but unauthorized identifiers. Sensitive operations such as refunds must not be executed solely because a model requested them.

## Decision

Only expose a curated tool registry. Each tool:

1. Parses arguments with a strict Zod schema.
2. Re-establishes the organization and permission context on the server.
3. Validates entity relationships and business rules.
4. Writes an audit entry.
5. Delegates sensitive effects to the approval system.

Model-supplied organization IDs are ignored. Sensitive tools return a proposal/approval request rather than executing. No tool can read across tenants. Tool outputs are structured and bounded so they cannot trivially exfiltrate entire datasets. Retrieved documents are delimited as untrusted content.

## Consequences

- The model is an advisor, not an authority.
- Some operations require two steps (proposal + approval), which is intentional.
- Tool schemas are the contract for both the model and tests.
