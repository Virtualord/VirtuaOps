# MCP server

`apps/mcp-server` exposes VirtuaOps to MCP-compatible agents. It is a separate process built with the official `@modelcontextprotocol/sdk` and supports **stdio** and **Streamable HTTP**.

The server is deliberately **not** a privileged back door. It signs in to the public HTTP API as a real workspace member, using the same CSRF cookie, access/refresh cookies, permission checks, organization scoping and audit trail as the web application. Anything an MCP client can do, that member could also do in the UI.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_URL` | `http://localhost:4000` | VirtuaOps API origin |
| `MCP_EMAIL` | required | Email of the workspace member |
| `MCP_PASSWORD` | required | Password for that member |
| `MCP_ORGANIZATION_ID` | first membership | Pin the tenant; mismatch is rejected |
| `MCP_TRANSPORT` | `stdio` | `stdio` or `http` |
| `MCP_HOST` | `127.0.0.1` | HTTP bind address |
| `MCP_PORT` | `4100` | HTTP port |
| `MCP_PUBLIC_URL` | `http://localhost:4100` | Allowed origin for browser-originated HTTP requests |
| `MCP_API_TOKEN` | unset | Bearer token; required for non-loopback binds, minimum 16 characters |
| `MCP_ALLOW_WRITES` | `true` | Set `false` to expose only read tools |
| `MCP_TIMEOUT_MS` | `30000` | Per-request API timeout |

Credentials belong in the MCP client's environment or a secrets manager, never in a committed file. Use a dedicated member with the smallest role that covers the intended tools; the API enforces that role on every call.

## Transports

### stdio

```bash
MCP_EMAIL=... MCP_PASSWORD=... pnpm dev:mcp
```

The process loads the nearest `.env` by walking up from its working directory. Protocol messages use stdout; diagnostics use stderr, so stdout stays clean for the client.

### Streamable HTTP

```bash
MCP_TRANSPORT=http \
MCP_HOST=0.0.0.0 \
MCP_API_TOKEN="$(openssl rand -hex 32)" \
MCP_EMAIL=... MCP_PASSWORD=... \
pnpm dev:mcp
```

- Endpoint: `POST /mcp` (stateless mode, JSON responses)
- Health: `GET /health` (unauthenticated, no workspace data)
- Auth: `Authorization: Bearer <MCP_API_TOKEN>`
- `GET /mcp` returns `405` because there is no session or standalone SSE stream to maintain.

Host and `Origin` are validated against `MCP_PUBLIC_URL` and loopback names to reduce DNS-rebinding risk. TLS termination is expected at a reverse proxy; do not expose plain HTTP beyond a private network.

All HTTP clients of one process share the configured member's API session. Run one process per member/tenant when that is not acceptable.

### Client example

```json
{
  "mcpServers": {
    "virtuaops": {
      "command": "pnpm",
      "args": ["--dir", "/srv/virtuaops", "--filter", "@virtuaops/mcp-server", "start"],
      "env": {
        "MCP_EMAIL": "agent@example.com",
        "MCP_PASSWORD": "use-a-secret-manager"
      }
    }
  }
}
```

MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: http://localhost:4100/mcp
# Header: Authorization: Bearer <token>
```

## Tools

### Read

| Tool | Returns |
| --- | --- |
| `get_workspace_context` | Signed-in user, active organization, role, permissions and counts. Call first. |
| `list_tickets` | Filtered, paginated ticket summaries with customer, order and latest run |
| `get_ticket` | Ticket, customer, order/shipments, up to 300 messages, approvals, five recent AI runs |
| `search_customers` | Customer summaries with order/ticket counts |
| `get_customer` | Profile, notes, lifetime value, recent orders and tickets |
| `list_orders` / `get_order` | Order summaries or full items, address, shipments and linked tickets |
| `list_approvals` / `get_approval` | Proposed actions, risk, evidence and decision history — never decisions |
| `list_ai_runs` / `get_ai_run` | Durable run state, observable steps, tool executions and checkpoints |
| `search_knowledge` | Tenant-scoped semantic search with document, chunk, score and excerpt |
| `get_analytics_overview` | Queue, SLA, AI acceptance, approval value and customer metrics |

### Write

Writes are rejected when `MCP_ALLOW_WRITES=false` or the member lacks the permission.

| Tool | API effect |
| --- | --- |
| `create_customer` | Creates a tenant-scoped customer |
| `create_ticket` | Creates a ticket and first message; may queue automatic investigation |
| `add_ticket_message` | Appends a `PUBLIC` reply or `INTERNAL` note |
| `update_ticket_status` | Validated transition with optimistic concurrency |
| `investigate_ticket` | Queues the durable LangGraph investigation (requires a running worker) |

There are intentionally **no** tools for approval decisions, team management, integrations, billing or settings. Approval must remain a human action with the full evidence in front of them.

## Resources and prompt

- `virtuaops://tickets/{ticketId}` — ticket JSON
- `virtuaops://approvals/{approvalId}` — approval JSON, read-only

`triage_ticket` is a prompt that asks the client to read the ticket, search policy, check consequential actions and stop before proposing execution. It restates that a human must approve external effects.

## Safety properties

- Write access is gated twice: `MCP_ALLOW_WRITES` in the MCP process and the member's permissions in the API.
- Organization context is resolved server-side from the authenticated membership; tool arguments cannot select another tenant.
- Approval decisions are excluded from the tool surface and from the MCP API client.
- The process never reads `NVIDIA_API_KEY` or the database directly.
- Tool errors are returned as MCP tool errors with the API message; credentials, cookies and stack traces are not echoed.
- Hidden model reasoning is never stored by VirtuaOps, so it cannot be returned by `get_ai_run`.

## Honest boundaries

- If the worker is not running, `investigate_ticket` creates a `QUEUED` run that will not progress.
- `create_ticket` reports the run id when automatic investigation is enabled; it does not wait for completion.
- External refunds, payments and carrier actions are unavailable in this build. Approved actions are recorded as internal executions with `externalSideEffect: false`, and MCP prompts must not claim otherwise.
- There is no MCP tool to upload or delete knowledge documents yet; use the web workspace.
