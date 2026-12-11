# Render free deployment (no credit card)

A zero-cost public deployment of the whole VirtuaOps stack using only free,
no-card tiers:

| Piece | Provider | Why |
| --- | --- | --- |
| App (web + API + worker + Caddy, one container) | Render free web service | No card required for free instances; Docker support |
| PostgreSQL + pgvector | Neon free plan | Permanent free plan, no card, pgvector included |
| Redis | Upstash free | 250 MB / 500K commands per month, no card |
| Uploads (optional) | Any S3-compatible bucket | Free-tier disk is ephemeral; local uploads vanish on redeploy |

This is a **demo-grade** deployment, not an always-on product tier. Read the
limits before you rely on it.

## Architecture

Render's free plan has no background-worker service type, so one Docker
service runs everything (the `render` stage at the end of
`infra/docker/Dockerfile`, started by `infra/render/entrypoint.sh`):

```text
Browser ─HTTPS─▶ Render edge ─HTTP─▶ Caddy :$PORT
                                     ├── /api/*, /socket.io/*, /health/* ──▶ api :4000
                                     └── everything else ─────────────────▶ web :3000
api + worker ──▶ Neon Postgres (pgvector) + Upstash Redis (rediss://)
```

- On boot the entrypoint runs `prisma migrate deploy`, then starts API,
  worker, web and Caddy; if any process exits the container exits so Render
  restarts the whole unit.
- The web build bakes same-origin relative URLs (`/api/v1`, socket `/`), so
  the assigned `*.onrender.com` hostname works without rebuilds.
- `render.yaml` at the repo root is the Blueprint: one free `web` service in
  `singapore`, health check at `/health/ready`.

## Limits you must accept

- **Spins down after 15 minutes idle** and takes about a minute to wake on the
  next visit. The worker sleeps with it; queued jobs wait in Postgres/Redis
  and execute after wake-up (durable outbox + recovery handle this).
- **512 MB RAM / 0.1 CPU**: enough for a demo, tight under load. If the
  service OOM-loops, you must upgrade the instance (paid) or split services.
- **750 free instance-hours/month** shared across the workspace.
- **Ephemeral filesystem**: uploads stored locally are lost on redeploy —
  use S3 storage (step 5) for knowledge documents you care about.
- **Neon free**: 1 GB storage per project, 100 CU-hours/month, then the
  project suspends until the next month. Data is not deleted.
- **Upstash free**: 500K commands/month. BullMQ polling counts commands —
  watch usage; a busy demo can exhaust this.
- Builds consume Render pipeline minutes; a monorepo Docker build can take
  10–20 minutes the first time.
- The seeded demo login is public. Do not enter real data on this deployment.

## Step 1 — Create the Neon database (Postgres + pgvector)

1. Sign up at <https://neon.tech> (GitHub/Google/email — no card).
2. **New Project** → name it `virtuaops`, region closest to you
   (e.g. Singapore / AWS ap-southeast-1).
3. Open the project → **Connection string** → choose the **pooled**
   connection string (`-pooler` host). Copy it now; you will paste it into
   Render in step 3. **Do not share this value anywhere public.**
4. (Optional now) In the SQL Editor run `CREATE EXTENSION IF NOT EXISTS vector;`
   — the first Prisma migration also does this; harmless either way.

## Step 2 — Create the Upstash Redis

1. Sign up at <https://upstash.com> (no card for the free tier).
2. Console → **Create Database** → name `virtuaops-redis`, region closest to
   your Neon region, plan **Free**.
3. Open the database → **Connect** / Details → copy the `rediss://…`
   connection string (Redis over TLS). You will paste it into Render.

## Step 3 — Deploy on Render from the Blueprint

1. Sign up at <https://render.com> with GitHub (no card needed for free
   instances).
2. Dashboard → **New** → **Blueprint** → connect this repository
   (`Virtualord/VirtuaOps`, branch `main`). Render reads `render.yaml`.
3. When prompted for the `sync: false` variables, paste:
   - `DATABASE_URL` — the Neon pooled connection string from step 1
   - `REDIS_URL` — the Upstash `rediss://…` string from step 2  
   `AUTH_SECRET` is generated for you. Never paste secrets anywhere else.
4. **Apply** — Render builds the Docker image (Dockerfile default final
   stage is the all-in-one `render` stage) and deploys the free web service.
   First build can take 10–20 minutes.
5. When the deploy succeeds, Render shows your URL:
   `https://virtuaops-<suffix>.onrender.com` (the exact subdomain may get a
   suffix if `virtuaops` is taken).

## Step 4 — Seed the demo data (optional) and sign in

The app starts empty. Two choices:

**A. Just register your own workspace** — open the URL, *Create a workspace*,
done.

**B. Seed the demo workspaces + demo login** — free Render services have no
shell, so run the one-off seed from your laptop against Neon:

```bash
git clone https://github.com/Virtualord/VirtuaOps.git && cd VirtuaOps
pnpm install
DATABASE_URL='<your Neon pooled connection string>' pnpm db:deploy
DATABASE_URL='<your Neon pooled connection string>' pnpm db:seed
```

The seed is idempotent and resets only the three known demo organizations.
Then sign in at your Render URL with the seeded account via the
**Use the seeded account** button on the login page (demo workspace:
Narmada Home & Living).

> Wait ~1 minute on first load after idle — the free service is waking up.

## Step 5 — Optional: persistent uploads (S3-compatible storage)

Without this, knowledge uploads live on the ephemeral disk and disappear on
redeploy. With any S3-compatible bucket (e.g. Cloudflare R2):

1. Create a bucket + API credentials at your storage provider.
2. In Render → your service → **Environment**, set:
   - `STORAGE_DRIVER=s3`
   - `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION` (use `auto` for R2), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
3. Manual Deploy → Deploy latest commit (or push any commit).

## Optional: real AI instead of the mock

The Blueprint sets `AI_PROVIDER=mock` (deterministic, free). To use NVIDIA
Nemotron, add in Render → Environment: `AI_PROVIDER=nvidia`,
`NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_MODEL`, then redeploy. API
usage is billed by NVIDIA (outside Render).

## Verify

```bash
curl https://<your-service>.onrender.com/health/ready
# {"data":{"status":"ready","checks":{"database":{"status":"ok",…},"redis":{"status":"ok",…}},…}}
```

Then open the URL in a browser: login page renders, sign-in works, and the
dashboard loads without CORS errors.

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| First visit hangs ~1 min, then works | Normal spin-up after idle |
| Service keeps restarting / OOM logs | 512 MB free RAM exceeded — reduce load, or upgrade the instance plan (paid) |
| Login fails / CORS errors in browser console | `WEB_URL` does not match the assigned `*.onrender.com` origin — check the Blueprint self-reference to `RENDER_EXTERNAL_URL` synced (Blueprint → Sync) |
| Jobs never run | Service spun down; trigger any HTTP request to wake it. Check `REDIS_URL` is the Upstash `rediss://` string |
| Database suspended errors | Neon monthly CU-hours or egress exhausted — resumes next month, or upgrade Neon |
| Uploads disappear after deploy | Expected on local storage — do step 5 (S3) |
| Build fails on pipeline minutes | Monthly included build minutes exhausted; wait for reset or reduce Docker build frequency |

## Cost summary

| Item | Cost |
| --- | --- |
| Render free web service | ₹0 (750 instance-hours/month) |
| Neon free Postgres | ₹0 (1 GB, 100 CU-hours/month) |
| Upstash free Redis | ₹0 (250 MB, 500K commands/month) |
| Card required | **No** |

Electricity/ISP are not involved — this runs entirely in the cloud, within
the free limits above.
