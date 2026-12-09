# Database operations

## Local start

With Docker:

```bash
docker compose up -d postgres redis
```

Without Docker on Nix-enabled machines:

```bash
pnpm services:up
pnpm services:status
```

The Nix script initializes `.data/postgres`, creates the `virtuaops` database and enables `vector`. It passes an explicit socket directory because the Nix build's compiled default (`/run/postgresql`) may not exist for a non-root user.

## Environment

The API, worker and MCP processes load the nearest `.env` by walking up from their package directory. Database scripts use `packages/database/scripts/run.mjs`, which loads the repository-root `.env` when present and otherwise relies on container-provided variables. This means `pnpm db:migrate` and `pnpm db:seed` work from the repository root exactly as documented.

`DATABASE_URL` and `DIRECT_DATABASE_URL` should point at the same database locally. In a pooled production setup, Prisma uses the pooled URL and migrations use the direct URL.

## Migrations

```bash
pnpm db:generate   # Prisma client after schema changes
pnpm db:migrate    # create/apply a migration in development
pnpm db:deploy     # apply committed migrations in CI/production
```

The initial migration enables `vector` and creates the HNSW index. Migrations are committed; do not use `db:push` against shared environments.

Production rollout order:

1. Back up the database (or confirm the managed snapshot).
2. Run `pnpm db:deploy` as a one-off task/job before the new API revision starts.
3. Deploy API, worker and MCP revisions.
4. Verify `/health/ready`, queue depth and a read/write smoke test.

Migrations must be backward compatible for one release when old and new API versions overlap: add columns/tables first, deploy code, remove old columns later.

## Seed

```bash
pnpm db:seed
```

The seed is idempotent for demo workspaces: it deletes and recreates only the allow-listed demo organizations (`narmada-home-living`, `deccan-pantry`, `kaveri-organics`) and the legacy `northstar-supply` slug. Non-demo organizations are never touched. It creates users, customers, products, orders, payments, invoices, shipments, knowledge documents, policies, tickets and representative AI runs, then prints the demo credentials.

Do not run the seed against a shared database. It is intended for local development, demos and CI.

## Backup and restore

Local:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=virtuaops.dump
pg_restore --clean --if-exists --dbname="$DATABASE_URL" virtuaops.dump
```

Managed PostgreSQL: enable automated backups and point-in-time recovery. Test a restore before relying on it. The vector index is rebuilt from document chunks if lost, but re-embedding costs provider calls; restore the table when possible.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `could not access file "$libdir/vector"` | PostgreSQL started without the pgvector library path | Start the pgvector-enabled PostgreSQL build; `pnpm services:up` uses `postgresql_17.withPackages [pgvector]` |
| `Environment variable not found: DATABASE_URL` | Script bypassed the wrapper | Use `pnpm db:*`; the wrapper loads the root `.env` |
| `P1001: Can't reach database server` | PostgreSQL not running or wrong host | `pnpm services:status`, check `DATABASE_URL` |
| Migrations hang | Advisory lock held by another migration | Inspect `pg_locks`; stop the other migration before retrying |
| Slow knowledge search | HNSW index missing or filters not tenant-selective | Check the migration, `EXPLAIN ANALYZE` the query |
| Outbox rows stuck in `PROCESSING` | Worker crashed mid-batch | The next relay batch returns the claim to `PENDING` once the five-minute reservation expires; investigate if it recurs |

## Reset

```bash
pnpm db:seed        # resets demo data, keeps the schema
pnpm db:reset       # drops and recreates the schema, then runs migrations
```

`db:reset` is destructive and refuses to run in production-style environments by Prisma's guard. Confirm the target URL before using it.
