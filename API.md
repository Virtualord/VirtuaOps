# API

Base path: `/api/v1`. When the API is running, a route index is served at `/docs` and the OpenAPI 3.1 document at `/openapi.json` (both at the server root, not under `/api/v1`).

All tenant-scoped routes are nested under `/organizations/:organizationId`. The API resolves the caller's active membership for that organization on every request.

## Conventions

- JSON request and response bodies unless noted.
- Auth cookies: `vo_access`, `vo_refresh` (HttpOnly) and `vo_csrf` (readable).
- Mutations require `x-csrf-token` matching the `vo_csrf` cookie.
- Success: `{ "data": ... , "meta"?: ... }`.
- Error: `{ "error": { "code", "message", "details"?, "requestId" } }`.
- Pagination: `page` (default 1), `pageSize` (default 20, max 100), `sort`, `order`, plus resource filters.
- Timestamps are ISO 8601 UTC.
- Monetary values are decimal strings with two places (for example `"1299.00"`) plus an ISO currency code (`INR`). Money is stored as PostgreSQL `Decimal(14,2)`, never as a float.
- Demo defaults are `en-IN`, `INR` and `Asia/Kolkata`.

## Authentication

| Method | Path | Description |
| --- | --- | --- |
| GET | `/auth/csrf` | Issue CSRF cookie and return token |
| POST | `/auth/register` | Create user, organization and OWNER membership, start session |
| POST | `/auth/login` | Password sign-in, start session |
| POST | `/auth/refresh` | Rotate refresh token and access token |
| POST | `/auth/logout` | Revoke active refresh token and clear cookies |
| GET | `/auth/me` | Current user and memberships |
| POST | `/auth/invitations/:token/accept` | Accept invitation after authentication |

## Organizations and team

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/organizations` | Authenticated |
| POST | `/organizations` | Authenticated |
| GET | `/organizations/:organizationId` | Membership |
| PATCH | `/organizations/:organizationId` | `organization:manage` |
| GET | `/organizations/:organizationId/members` | Membership |
| PATCH | `/organizations/:organizationId/members/:membershipId` | `team:manage` |
| GET | `/organizations/:organizationId/invitations` | `team:manage` |
| POST | `/organizations/:organizationId/invitations` | `team:manage` |
| DELETE | `/organizations/:organizationId/invitations/:invitationId` | `team:manage` |

## Customers

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/customers` | Search, filter, paginate |
| POST | `/organizations/:id/customers` | Create customer |
| GET | `/organizations/:id/customers/:customerId` | Profile with orders and tickets |
| PATCH | `/organizations/:id/customers/:customerId` | Update profile |

## Products, orders, shipments

| Method | Path | Description |
| --- | --- | --- |
| GET/POST | `/organizations/:id/products` | List/create products |
| PATCH | `/organizations/:id/products/:productId` | Update product |
| GET/POST | `/organizations/:id/orders` | List/create orders |
| GET | `/organizations/:id/orders/:orderId` | Order with items and shipments |
| GET | `/organizations/:id/shipments` | List shipments |
| GET | `/organizations/:id/shipments/:shipmentId` | Tracking timeline |

## Tickets and messages

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/tickets` | Filter by status, priority, assignee, search |
| POST | `/organizations/:id/tickets` | Create ticket + first message + outbox event |
| GET | `/organizations/:id/tickets/:ticketId` | Ticket, customer, order, messages, AI context |
| PATCH | `/organizations/:id/tickets/:ticketId` | Update subject/priority/category with `version` |
| POST | `/organizations/:id/tickets/:ticketId/assign` | Assign/unassign (manager+) |
| POST | `/organizations/:id/tickets/:ticketId/status` | Validated status transition |
| GET | `/organizations/:id/tickets/:ticketId/messages` | Conversation timeline |
| POST | `/organizations/:id/tickets/:ticketId/messages` | Public reply or internal note |
| POST | `/organizations/:id/tickets/:ticketId/investigate` | Enqueue AI run (idempotent per active run) |

Mutation requires `If-Match`-style `version` for tickets to prevent lost updates.

## Approvals

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/approvals` | Filter pending/decided |
| GET | `/organizations/:id/approvals/:approvalId` | Full evidence and execution history |
| POST | `/organizations/:id/approvals/:approvalId/approve` | Conditional decision, enqueue execution |
| POST | `/organizations/:id/approvals/:approvalId/reject` | Conditional decision with reason |

Approval decision endpoints require `approvals:decide` (OWNER, ADMIN, MANAGER) and can be called only once.

## AI runs

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/ai-runs` | Filter by status/ticket |
| GET | `/organizations/:id/ai-runs/:runId` | Steps, checkpoints, tool executions, approval link, summary |

Prompts and hidden reasoning are not returned.

## Knowledge

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/knowledge` | Documents and ingestion state |
| POST | `/organizations/:id/knowledge` | Upload multipart file (PDF/TXT/MD) or text document |
| GET | `/organizations/:id/knowledge/:documentId` | Metadata and chunk summary |
| POST | `/organizations/:id/knowledge/:documentId/retry` | Retry failed ingestion |
| DELETE | `/organizations/:id/knowledge/:documentId` | Soft-delete + remove chunks |
| GET | `/organizations/:id/knowledge/search?q=` | Tenant-filtered retrieval with citations |

## Analytics, audit, notifications, integrations

| Method | Path | Description |
| --- | --- | --- |
| GET | `/organizations/:id/analytics/overview` | Real counts, SLA, resolution, AI acceptance |
| GET | `/organizations/:id/analytics/trends?days=30` | Ticket volume and resolution time series |
| GET | `/organizations/:id/audit` | Filterable audit trail (manager+) |
| GET | `/organizations/:id/notifications` | Current user's notifications |
| POST | `/organizations/:id/notifications/:notificationId/read` | Mark one read |
| POST | `/organizations/:id/notifications/read-all` | Mark all read |
| GET | `/organizations/:id/integrations` | Connected integration state |
| PATCH | `/organizations/:id/integrations/:integrationId` | Enable/disable and update non-secret metadata |

## Health and meta

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | PostgreSQL and Redis readiness |
| GET | `/health/version` | Version and git SHA |
| GET | `/openapi.json` | OpenAPI 3.1 document |
| GET | `/docs` | Human-readable route index |

## Socket.IO

Connect with credentials to `NEXT_PUBLIC_SOCKET_URL`. Handshake authentication uses the access cookie. The server verifies membership before joining `org:<organizationId>`. Client emits `organization:subscribe` with the active organization ID; server re-verifies.

Server events: `ticket.created`, `ticket.updated`, `ticket.assigned`, `message.created`, `ai.run.started`, `ai.run.progress`, `ai.run.completed`, `ai.run.failed`, `approval.pending`, `approval.approved`, `approval.rejected`, `notification.created`.

## MCP server

The MCP process is not part of `/api/v1`; it calls the API as an authenticated member. See [docs/api/mcp.md](./docs/api/mcp.md). In short:

- `MCP_TRANSPORT=stdio` (default) or `http`.
- HTTP listens on `MCP_HOST:MCP_PORT` (default `127.0.0.1:4100`) at `/mcp`, with `GET /health`.
- `MCP_API_TOKEN` is mandatory for non-loopback binds and is checked as `Authorization: Bearer`.
- `MCP_EMAIL`/`MCP_PASSWORD` identify a real workspace member; `MCP_ORGANIZATION_ID` pins the tenant.
- `MCP_ALLOW_WRITES=false` exposes only read tools.
- Approval decisions (`approve`/`reject`) are intentionally absent.
