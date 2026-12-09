# Real-time updates

VirtuaOps uses Socket.IO for organization-scoped operational events. The server pushes **invalidation signals**, not authoritative state; the web client refetches through TanStack Query.

## Connection

- URL: `NEXT_PUBLIC_SOCKET_URL` (defaults to the API origin)
- Path: `/socket.io`
- Credentials: `withCredentials` and the `vo_access` cookie
- Handshake: the server reads the cookie, verifies the JWT and stores `userId` on the socket
- Rooms: `user:<userId>` on connect; `org:<organizationId>` only after membership verification

A browser cannot choose an arbitrary tenant: `organization:subscribe` re-checks `Membership.status = ACTIVE` and the organization's `deletedAt`, then leaves any previous `org:` room. The handshake query can bootstrap a room, but the same check applies.

## Events

| Event | Typical invalidation |
| --- | --- |
| `ticket.created` | ticket list, overview counts |
| `ticket.updated`, `ticket.assigned` | ticket list and detail |
| `message.created` | ticket thread |
| `ai.run.started`, `ai.run.progress` | ticket detail, AI run ledger |
| `ai.run.completed`, `ai.run.failed` | ticket, approvals, analytics, AI runs |
| `approval.pending` | approvals, overview |
| `approval.approved`, `approval.rejected` | approvals, ticket, AI runs |
| `notification.created` | notification bell/list |

Payloads contain IDs, status and compact fields; they never contain prompt text or model reasoning.

## Delivery path

1. A business transaction inserts an `OutboxEvent`.
2. The worker relay claims pending rows with `FOR UPDATE SKIP LOCKED`.
3. The relay publishes to Redis and enqueues queue work (investigation, ingestion, approval, notification).
4. The API's Redis subscriber receives the event and emits to `org:<organizationId>`.
5. Every API replica with the Redis adapter receives it; clients invalidate and refetch.

If Redis is unavailable, real-time delivery degrades: the API can still serve reads and writes, jobs wait, and the UI falls back to manual refetch on navigation. Events remain in PostgreSQL and are retried with backoff; after eight attempts they are marked `FAILED` for inspection.

## Why invalidate instead of patch

Optimistic cache patching across several resources is easy to get subtly wrong. Emitting a signal and refetching keeps the UI consistent with the server, including derived fields such as message counts, approval status and analytics aggregates. Latency is acceptable because events are small and queries are indexed by organization.

## Testing

- Worker unit tests cover outbox routing and real-time payload publication.
- API integration tests cover authenticated tenant isolation.
- The web client's socket provider is wired to TanStack Query invalidation; verify it manually with two browsers signed into different organizations.
