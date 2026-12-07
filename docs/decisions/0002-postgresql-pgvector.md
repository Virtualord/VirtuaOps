# ADR-0002: PostgreSQL with pgvector

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The business data model is highly relational: organizations own customers, customers own orders, orders own shipments, and tickets reference all of them. Knowledge retrieval must be filtered by organization and ideally by document/version. A separate vector database would duplicate authorization metadata and require cross-store consistency.

## Decision

Use PostgreSQL as the single source of truth and pgvector for document chunk embeddings. Embeddings live in a `vector(1536)` column on `DocumentChunk`. Retrieval uses cosine distance with an explicit organization filter; chunks without an embedding are excluded. There is no keyword fallback in the current implementation.

## Consequences

- Tenant scoping and vector search share one transactional store.
- Operational footprint is smaller for a portfolio deployment.
- At very large corpus sizes, a dedicated vector index or search engine may be warranted; HNSW indexes and read replicas are the first scaling levers.
- Embedding dimension changes require a migration or a separate embedding table.
