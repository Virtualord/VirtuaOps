# Docker Compose

The repository includes a local, production-shaped stack:

```bash
cp .env.example .env
# set AUTH_SECRET (openssl rand -base64 48) and demo/MCP credentials
docker compose up --build -d
docker compose --profile tools run --rm seed     # optional: destructive demo data
```

| Service | URL / role |
| --- | --- |
| `web` | http://localhost:3000 |
| `api` | http://localhost:4000 (`/health/ready`, `/docs`) |
| `worker` | no inbound traffic; queues, outbox, AI workflows |
| `postgres` | pgvector/pgvector:pg17, port 5432 |
| `redis` | Redis 7, port 6379 |
| `migrate` | one-off `prisma migrate deploy`, must complete before API/worker |
| `mcp` | optional profile, http://localhost:4100 |
| `seed` | optional tools profile, destructive demo seed |

## Images

`infra/docker/Dockerfile` is a single workspace build with an `APP` build argument. The final stage keeps the pnpm workspace install because `api`, `worker` and `mcp-server` run TypeScript through `tsx`. Web is built with `next build`.

```bash
docker build -f infra/docker/Dockerfile --build-arg APP=api -t virtuaops-api .
```

Build args `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` are baked into the web bundle at build time. They must be browser-reachable URLs, not Compose service names.

## Environment

Compose supplies container-safe overrides (`postgres`, `redis`, `/app/.data/uploads`) and reads the rest from `.env`. Do not commit `.env`. `AUTH_SECRET` is required; the API will refuse to start without it.

The local stack intentionally runs the API/worker/MCP with the `NODE_ENV` from `.env` (normally `development`) so `COOKIE_SECURE=false` is valid over plain HTTP. The web container runs `next start` with `NODE_ENV=production`. For a real HTTPS deployment, set `NODE_ENV=production` and `COOKIE_SECURE=true` together; the API validates that pair.

The MCP profile requires:

```dotenv
MCP_EMAIL=...
MCP_PASSWORD=...
MCP_API_TOKEN=<at least 16 characters>
```

Run it with:

```bash
docker compose --profile mcp up -d mcp
curl http://localhost:4100/health
```

The API container shares the `uploads` volume with the worker so document ingestion can read uploaded files.

## Operations

```bash
docker compose ps
docker compose logs -f api worker
docker compose exec postgres psql -U virtuaops -d virtuaops
docker compose run --rm migrate
docker compose down          # keeps volumes
docker compose down -v       # destroys local data
```

`migrate` exits after applying migrations. If it fails, API and worker do not start (`service_completed_successfully` dependency).

## Verification status

Docker is **not installed in the development environment used for this repository**, so the images and Compose file have been syntax-checked and reviewed but not executed locally. The application itself is verified against native PostgreSQL 17 + pgvector and Redis. Treat the first Docker build as an untested path and report issues.

## Production notes

- Run one migration task per release, before rolling application tasks.
- Pin image digests in production; Compose tags are mutable.
- Set `COOKIE_SECURE=true` behind HTTPS and a real `COOKIE_DOMAIN`.
- Use a managed PostgreSQL with pgvector and a managed Redis; do not run the local Compose database in production.
- The MCP container is optional; put it on a private network and keep `MCP_API_TOKEN` in a secret store.
