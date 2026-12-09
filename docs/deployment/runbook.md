# Operations runbook

## First checks

```bash
curl -s http://localhost:4000/health/ready
curl -s http://localhost:4000/health/version
docker compose ps                       # if using Compose
docker compose logs -f api worker
```

Readiness must show PostgreSQL and Redis as `ok`. A `503` means the API will fail closed; fix dependencies before investigating application errors.

## Local network access (development)

The web app and API listen on all interfaces, but browser clients must be given URLs they can reach. Keep the public URLs on loopback and point the server-side URLs at the LAN address, then restart the stack:

```dotenv
WEB_URL=http://192.168.1.50:3000
API_URL=http://192.168.1.50:4000
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```

`next.config.ts` loads the repository `.env` so these values are available during the Next build. In the browser, `resolveServiceUrl` replaces a loopback API/socket hostname with the hostname that served the page. That keeps `localhost` and the LAN address working with the same cookies, CSRF token and configuration. `WEB_URL` and `API_URL` must use the LAN address so CORS, invitation links and the dev-origin allowlist are correct.

Allow both ports through the host firewall, scoped to the local subnet:

```bash
sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp comment 'VirtuaOps web dev'
sudo ufw allow from 192.168.1.0/24 to any port 4000 proto tcp comment 'VirtuaOps API dev'
```

Then open `http://<lan-ip>:3000` from another device on the same network. Both `http://localhost:3000` and `http://<lan-ip>:3000` work on the host. `COOKIE_SECURE` must remain `false` for plain HTTP development; production deployments require HTTPS and browser-reachable URLs baked at build time (see `docs/deployment/docker.md`).

## Stuck or failed AI run

1. Inspect the run and its checkpoints:

```sql
SELECT id, status, "currentStep", error, "startedAt", "completedAt"
FROM "AIRun" WHERE id = '<runId>';

SELECT step, state, "createdAt"
FROM "AICheckpoint" WHERE "runId" = '<runId>' ORDER BY "createdAt";
```

2. Check the queue:

```bash
# Requires redis-cli
redis-cli LLEN bull:ai-workflows:wait
redis-cli ZCARD bull:ai-workflows:delayed
redis-cli ZCARD bull:ai-workflows:failed
```

3. If the worker was down, start it. Queued jobs resume automatically.
4. If a row is `RUNNING` with no active job (worker crash), there is **no automatic stale-run reaper**. Confirm the worker is not processing it, then either start a new investigation from the UI (which rejects active runs) or reset deliberately:

```sql
UPDATE "AIRun"
SET status = 'QUEUED', "currentStep" = 'requeued', error = NULL,
    "startedAt" = NULL, "completedAt" = NULL
WHERE id = '<runId>' AND status = 'RUNNING';
```

Then insert a new outbox event (`ai.investigation.requested` with `runId`, `ticketId`) or use the API to start a fresh run after resetting to a terminal status. Reset only after checking the checkpoint trail; do not duplicate a run that is still executing.

5. `FAILED` runs with `AI_OUTPUT_INVALID` usually indicate provider/schema drift. Reproduce with `AI_PROVIDER=mock` to isolate the workflow from the model.

## Stuck approval

```sql
SELECT id, status, type, "decidedAt", "executedAt", "executionError"
FROM "Approval" WHERE status IN ('PENDING', 'APPROVED', 'EXECUTING', 'FAILED');
```

- `PENDING`: waiting for a human. Check notifications and the approvals page.
- `APPROVED` but not executing: the outbox event or worker is stuck. Check `OutboxEvent` for `approval.approved` and the `ai-workflows` queue.
- `EXECUTING` for more than a few minutes: likely a worker crash. Inspect `ToolExecution`; if no execution row exists, the transaction never committed. Reset carefully to `APPROVED` only after confirming no partial message/execution state, then requeue.
- `FAILED`: read `executionError`. Fix the cause; there is no automatic retry loop for execution.

Never edit an approval to `EXECUTED` by hand. The execution creates a `ToolExecution`, message, audit row and run output as one transaction.

## Outbox stuck

The relay claims rows with `FOR UPDATE SKIP LOCKED` and reserves `availableAt` for five minutes. A crash leaves `PROCESSING` rows; the next relay batch after the reservation expires returns them to `PENDING`.

```sql
SELECT type, status, attempts, "availableAt", "lastError"
FROM "OutboxEvent"
WHERE status <> 'PUBLISHED'
ORDER BY "createdAt" DESC LIMIT 50;
```

- Repeated `FAILED`: inspect `lastError`, fix the consumer/payload, then set the row to `PENDING` with `attempts = 0` and `availableAt = NOW()`.
- Growing `PENDING` backlog: worker not running, Redis down, or a poison event blocking a batch. The relay isolates per-event failures, but a slow downstream can still reduce throughput.

## Knowledge ingestion

Documents move `UPLOADED → PROCESSING → READY` or `FAILED` with an error. Check the `document-ingestion` queue and worker logs. Failed ingestion can be retried from the knowledge page, which creates a new outbox event. Confirm the file still exists in the storage volume/bucket.

## Redis

Redis carries queues and real-time fan-out, not the source of truth.

- API reads/writes continue during a Redis outage; readiness reports degraded.
- Queue work pauses; runs remain `QUEUED`.
- Socket.IO falls back to local delivery and cannot fan out across API replicas.

Restore Redis, then verify queue depth and re-run readiness. Do not flush Redis in production unless you accept losing queued jobs; inspect `bull:*` keys first.

## PostgreSQL

- Connection exhaustion: check `pg_stat_activity`, lower Prisma pool size per replica, or add PgBouncer. Migrations need a direct connection.
- Long transactions: `SELECT * FROM pg_stat_activity WHERE state <> 'idle' ORDER BY query_start;`
- Vector search slow: verify the HNSW index exists and the query filters by `organizationId`.
- Restore from backup/PITR before attempting manual repairs on tenant data.

## Secret rotation

| Secret | Effect |
| --- | --- |
| `AUTH_SECRET` | Invalidates access tokens and may break refresh-token encryption flows; expect re-login |
| NVIDIA key | No user impact; restart worker/API after changing |
| Database credentials | Update the secret and all service tasks together; migrations use the direct URL |
| Redis credentials | Update API, worker and real-time connections together |
| MCP credentials/token | Restart MCP; existing HTTP clients must use the new bearer token |

Never log secret values or paste them into tickets. Rotate immediately if a key is committed; removing it from git history is not enough.

## Notification delivery

Email/SMS providers are not configured. The notification queue acknowledges jobs and records that delivery is in-app only. Do not interpret the notification job as proof of an external email.

## Escalation evidence

Capture request IDs, run IDs, approval IDs, queue names and timestamps. API logs are structured JSON with request IDs; worker logs include run/job context. Redact customer data before sharing outside the organization.
