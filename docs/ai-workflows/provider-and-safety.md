# AI provider and safety

## Provider abstraction

`packages/ai` defines a small provider interface (`name`, `model`, `generateObject`, `generateText`). Two implementations exist:

- **NVIDIA** (`providers/nvidia.ts`): OpenAI-compatible chat completions against `NVIDIA_BASE_URL` (default `https://integrate.api.nvidia.com/v1`) with `NVIDIA_MODEL` (default `nvidia/nemotron-3-ultra-550b-a55b`).
- **Mock** (`providers/mock.ts`): deterministic rule-based triage for local development, tests and CI. It exercises the complete workflow without network access.

Selection happens once in the worker/client layer from `AI_PROVIDER`. The key is read only by the backend process and is never sent to the browser, logged or persisted.

## NVIDIA request policy

- `Authorization: Bearer <NVIDIA_API_KEY>` is set from configuration in memory.
- Requests have an `AbortSignal.timeout(AI_TIMEOUT_MS)`.
- Transient failures (timeouts, 429, 5xx) are retried with bounded exponential backoff plus jitter; `Retry-After` is respected when present.
- Model output is requested as JSON. If parsing or Zod validation fails, the adapter makes up to two attempts with a correction message and then throws `AI_OUTPUT_INVALID`.
- Prompt logging is off by default. There is currently **no code path that persists prompts**; `AI_LOG_PROMPTS` is reserved configuration and not wired to storage.
- The provider strips markdown fences and extracts the first JSON object, but never “repairs” fields silently: invalid data fails the run.

## Output contract

`triageResultSchema` is strict at every level. Unknown fields are rejected. Bounds limit abusive output:

- summary ≤ 600 characters, rationale ≤ 1,200, customer message ≤ 2,400;
- 1–8 findings, ≤ 6 risks, ≤ 5 citations;
- action is one of four values; `amount` is a non-negative decimal string in the organization currency, or null;
- confidence is 0–1.

The contract forces a customer-ready message and policy citations, which the approval UI displays as evidence. The server still decides whether an approval is required; it does not trust `approvalRequired` alone for refunds or reshipments.

## Prompt-injection posture

Customer messages and retrieved policy text are untrusted **data**, explicitly labelled as such in the system prompt. They are placed inside delimited blocks. The model has no SQL, shell, HTTP or arbitrary tool access: it can only produce a triage object. Business actions execute in server code with validated arguments and tenant scoping.

Risks that remain:

- A malicious document can influence the recommendation or wording within the contract. Human approval and policy review are the control.
- Retrieved text can include sensitive customer data; it is stored in the tenant's own database only.
- Model confidence is advisory and is not used as an authorization signal.

## Retrieval

- Chunking is deterministic (`packages/ai/src/chunk.ts`) with overlap and size limits.
- Default embedding is a local hash embedding (`local-hash`) for offline development. It is lexical, **not** semantic quality, and no benchmark claims are made for it.
- `EMBEDDING_PROVIDER=nvidia` uses the configured NVIDIA embedding endpoint and dimensions; the pgvector column is `vector(1536)`.
- Search filters by `organizationId` in SQL before ordering by cosine distance; results carry document title, chunk index, score and excerpt.

## Observability and privacy

- The API run ledger stores classification, retrieval summaries, findings, proposal, usage, latency and errors.
- Hidden chain-of-thought is never requested for storage and is not returned by any endpoint or MCP tool.
- Audit records contain actions and entity IDs, not prompts or secrets.
- Provider errors are bounded before persistence; keys and authorization headers are never included.
- The mock provider records `provider: 'mock'` so demos cannot be mistaken for live inference.
