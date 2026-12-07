# ADR-0007: NVIDIA Nemotron through a provider adapter

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

VirtuaOps targets NVIDIA Nemotron through NVIDIA's hosted OpenAI-compatible inference API. The exact model, parameter ranges and response behavior may change. Local development and CI cannot depend on a paid external key. Chat and embeddings have different providers and lifecycles.

## Decision

Define a narrow `AIProvider` interface for structured generation (`generateObject`) and text generation (`generateText`). Implement:

- `NVIDIAProvider` using `fetch` against the OpenAI-compatible chat-completions endpoint, with a configurable `NVIDIA_BASE_URL`, model, timeout and bounded retries. It handles rate limits, outages and malformed responses.
- `MockProvider` returning deterministic, scenario-specific output for local development and CI.

Validate all structured output with Zod. Do not rely on native structured outputs or expose hidden reasoning. Keep embedding generation behind a separate `EmbeddingProvider` interface with a local deterministic hash implementation for development and an NVIDIA-compatible implementation for configured environments.

The model name requested for the product (`nvidia/nemotron-3-ultra-550b-a55b`) is configurable; the adapter does not assume undocumented endpoints or parameters.

## Consequences

- Switching providers does not require rewriting the workflow.
- CI is deterministic and free.
- The mock is explicitly not a quality benchmark.
- Provider-specific capabilities must be verified against current NVIDIA documentation before enabling them in production.
