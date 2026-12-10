# Free single-VM deployment

**Status: authored deployment target, not deployed or verified in this environment.**

This is the zero-cost path for running the complete VirtuaOps stack without AWS:
web, API, worker, PostgreSQL with pgvector, Redis, uploads and HTTPS, all on one
Oracle Cloud **Always Free** ARM VM.

It is suitable for a portfolio demo, a staging environment or a personal
deployment. It is **not** a production HA architecture: one host, one database,
one Redis instance, no SLA and no managed backups.

## Why this option

| Option | Web | API | Worker | PostgreSQL + pgvector | Redis | Truly free? |
| --- | --- | --- | --- | --- | --- | --- |
| Oracle Always Free VM | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ within Always Free limits |
| Render free + Neon + Upstash | ✅ | ✅ | ❌ no free worker | ✅ | ✅ | ❌ worker needs a paid instance |
| Vercel + Render + Neon | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ worker/WebSocket limits |
| GCP e2-micro | ✅ | ✅ | ✅ | ⚠️ 1 GB RAM is tight | ✅ | ✅ but 1 GB egress/month |
| AWS free tier | — | — | — | — | — | ❌ not permanent |

Oracle gives enough compute for the whole Compose stack, 10 TB/month of outbound
traffic and 200 GB of block storage. The trade-offs are account verification, ARM
capacity availability and possible reclamation of genuinely idle instances.

## Architecture

```text
Internet
   │
   ▼
Caddy :443  ── /api/*, /socket.io/*, /health/* ──▶ api:4000 ──▶ postgres:5432
   │                                                  │        └▶ redis:6379
   └── everything else ─────────────────────────────▶ web:3000
                                                      │
                                              worker ─┘ (BullMQ + AI workflows)
```

Caddy obtains a Let's Encrypt certificate automatically. Web and API share one
origin, so the HttpOnly auth cookies and CSRF double-submit cookie work without
cross-site cookie configuration.

## Cost

| Item | Free allowance | Expected demo usage |
| --- | --- | --- |
| Ampere A1 compute | 1,500 OCPU-hours + 9,000 GB-hours/month (2 OCPU / 12 GB always-on) | Within |
| Block volume | 200 GB total | 100 GB boot volume |
| Outbound transfer | 10 TB/month | Far below |
| Public IPv4 | Included with the instance | 1 address |
| TLS certificate | Let's Encrypt via Caddy | Free |
| DNS | DuckDNS subdomain | Free |
| AI | `AI_PROVIDER=mock` | Free, no API key |
| **Total** | | **₹0/month** |

Oracle may ask for a credit or debit card to verify identity. Always Free
resources are not charged, but the card check may place a temporary
authorization hold. Do not upgrade the account to Pay As You Go unless you
intend to pay for resources above the Always Free limits.

## Prerequisites

- An Oracle Cloud account. A card is normally required for verification.
- An SSH key pair for the VM.
- A free [DuckDNS](https://www.duckdns.org) subdomain, or a domain you own.
- This repository on GitHub, and Git access from the VM.

## 1. Create the Always Free instance

In the Oracle Cloud console:

1. Choose a **home region** close to you, for example Mumbai (`ap-mumbai-1`) or
   Hyderabad (`ap-hyderabad-1`). The home region cannot be changed later.
2. Open **Compute → Instances → Create instance**.
3. Configure:
   - **Image:** Ubuntu 24.04 (or the current Ubuntu LTS image)
   - **Shape:** Ampere → `VM.Standard.A1.Flex`
   - **OCPUs:** 2
   - **Memory:** 12 GB
   - **Boot volume:** 100 GB
   - **Public IPv4 address:** assign one
   - **SSH keys:** upload or paste your public key
4. Create the instance and note its public IP. An ephemeral IP survives a
   stop/start but is deleted if the instance is terminated; reserve the public
   IP if you may recreate the instance, and update DuckDNS if the address
   changes.

If you see **“Out of host capacity”**, try another availability domain, retry
later, or create a 1 OCPU / 6 GB instance. Do not create paid shapes.

Useful references:

- [Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [Launching your first Linux instance](https://docs.oracle.com/en-us/iaas/Content/GSG/Reference/overviewworkflow.htm)

## 2. Point a free hostname at the VM

With DuckDNS:

1. Sign in at <https://www.duckdns.org>.
2. Create a subdomain such as `virtuaops-aditya`.
3. Set its IP to the instance's public IPv4 address.
4. Your domain is `virtuaops-aditya.duckdns.org`.

Verify from your machine:

```bash
dig +short virtuaops-aditya.duckdns.org
```

It must return the VM's public IP before starting Caddy.

If you already own a domain, create an **A record** for the hostname instead.

## 3. Open the firewall

In the Oracle console, open the VCN's **Default Security List** and add ingress
rules:

| Source | Protocol | Port | Purpose |
| --- | --- | --- | --- |
| `0.0.0.0/0` | TCP | 80 | Let's Encrypt HTTP challenge + HTTP redirect |
| `0.0.0.0/0` | TCP | 443 | HTTPS |
| Your IP `/32` | TCP | 22 | SSH (restrict this) |

On Ubuntu, also allow the ports locally:

```bash
sudo apt-get install -y ufw
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

If you use a different firewall image, allow the same ports there too. Docker
publishes container ports through its own rules, so the Oracle security list is
the outer boundary that must allow 80 and 443.

## 4. Install Docker

SSH into the instance:

```bash
ssh -i ~/.ssh/your-key ubuntu@YOUR_PUBLIC_IP
```

Then:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker
docker compose version
```

Log out and back in if `docker` still asks for `sudo`.

## 5. Clone the repository

```bash
git clone https://github.com/Virtualord/VirtuaOps.git
cd VirtuaOps
git switch main
git log --oneline -3
```

If the repository is private, use a GitHub fine-grained token, a deploy key or
`gh auth login` instead of embedding credentials in the URL.

## 6. Configure the environment

```bash
cp infra/free/env.example .env
chmod 600 .env

openssl rand -base64 48   # AUTH_SECRET
openssl rand -hex 24      # POSTGRES_PASSWORD
```

Edit `.env`:

```bash
nano .env
```

Set at least:

```dotenv
DOMAIN=virtuaops-aditya.duckdns.org
POSTGRES_PASSWORD=<the hex value>
AUTH_SECRET=<the base64 value>
```

Rules:

- `DOMAIN` is the hostname only: no `https://`, no trailing slash.
- `POSTGRES_PASSWORD` should stay hex so it is safe inside `DATABASE_URL`.
- Keep `COOKIE_SECURE=true`.
- Leave `AI_PROVIDER=mock` for a free demo. The mock provider exercises the
  complete investigation and approval workflow without external inference.
- Do not commit `.env`.

Export the hostname for the commands in this guide:

```bash
export DOMAIN=virtuaops-aditya.duckdns.org
```

The compose file derives `WEB_URL`, `API_URL`, `NEXT_PUBLIC_API_URL` and
`NEXT_PUBLIC_SOCKET_URL` from `DOMAIN`.

## 7. Build and start

```bash
docker compose -f docker-compose.free.yml up -d --build
```

The first build compiles the Next.js app and can take 10–25 minutes on 2 ARM
OCPUs. Watch progress:

```bash
docker compose -f docker-compose.free.yml ps
docker compose -f docker-compose.free.yml logs -f migrate
docker compose -f docker-compose.free.yml logs -f caddy
```

Wait until `caddy` has obtained the certificate and `api` is healthy.

Check readiness from your laptop (or add
`--resolve "$DOMAIN:443:127.0.0.1"` when running it on the VM):

```bash
curl -fsS "https://$DOMAIN/health/ready"
```

Expected shape:

```json
{
  "data": {
    "status": "ready",
    "checks": {
      "database": { "status": "ok" },
      "redis": { "status": "ok" }
    }
  }
}
```

## 8. Load the demo data

Only for a demo workspace:

```bash
docker compose -f docker-compose.free.yml --profile tools run --rm seed
```

This is idempotent and resets only the three known demo organizations. **Never
run it against a real production database.**

Sign in at `https://$DOMAIN`:

- **Email:** `demo@virtuaops.ai`
- **Password:** `VirtuaOps!2026`

The demo owner is **Aditya Patkar**, owner of Narmada Home & Living, Deccan
Pantry and Kaveri Organics. Use the organization switcher to move between them.

## 9. Verify the important paths

```bash
# Web
curl -I "https://$DOMAIN"

# API readiness
curl -fsS "https://$DOMAIN/health/ready"

# API version
curl -fsS "https://$DOMAIN/health/version"

# Socket.IO endpoint should not be a 404
curl -I "https://$DOMAIN/socket.io/?EIO=4&transport=polling"
```

In the browser, check:

- login and organization switching
- a ticket investigation and an approval
- an order, invoice and shipment
- AI runs, audit and team pages
- mobile width (320 px and 390 px)
- no mixed-content or CORS errors in the console

## Operations

### Logs

```bash
docker compose -f docker-compose.free.yml logs -f api
docker compose -f docker-compose.free.yml logs -f worker
docker compose -f docker-compose.free.yml logs -f web
docker compose -f docker-compose.free.yml logs -f caddy
```

### Restart

```bash
docker compose -f docker-compose.free.yml restart api worker web
```

### Stop without deleting data

```bash
docker compose -f docker-compose.free.yml down
```

Do **not** use `down -v` unless you intend to delete PostgreSQL, Redis, uploads
and Caddy certificates.

### Update the deployment

```bash
git pull --ff-only
docker compose -f docker-compose.free.yml up -d --build
```

`migrate` runs `prisma migrate deploy` before the API and worker start.

### Back up the database

```bash
mkdir -p ~/virtuaops-backups

docker compose -f docker-compose.free.yml exec -T postgres \
  pg_dump -U virtuaops -d virtuaops \
  | gzip > ~/virtuaops-backups/db-$(date +%F).sql.gz
```

Back up uploads too:

```bash
docker run --rm \
  -v virtuaops-free_uploads:/data \
  -v ~/virtuaops-backups:/backup \
  alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

Confirm the volume name with:

```bash
docker volume ls | grep uploads
```

Copy backups off the VM with `scp` or your normal backup tool. A backup that only
exists on the same VM is not a backup.

### Restore the database

```bash
gunzip -c ~/virtuaops-backups/db-YYYY-MM-DD.sql.gz \
  | docker compose -f docker-compose.free.yml exec -T postgres \
      psql -U virtuaops -d virtuaops
```

### Reset the public demo

```bash
docker compose -f docker-compose.free.yml --profile tools run --rm seed
```

## Optional additions

### Real NVIDIA inference

```dotenv
AI_PROVIDER=nvidia
NVIDIA_API_KEY=your-key
```

Then:

```bash
docker compose -f docker-compose.free.yml up -d api worker
```

Keep the AI rate limit and your provider spending limit in place. Do not put an
API key in a public repository or in client-side code.

### MCP server

The MCP process is intentionally not part of this compose file. Run it locally
against the deployed API:

```bash
API_URL="https://$DOMAIN" \
MCP_EMAIL="demo@virtuaops.ai" \
MCP_PASSWORD="VirtuaOps!2026" \
pnpm dev:mcp
```

Use a dedicated least-privilege workspace member for real use, and keep
`MCP_TRANSPORT=stdio` unless you deliberately expose an HTTP endpoint with
`MCP_API_TOKEN`.

### Custom domain

Point an A record at the VM, change `DOMAIN` in `.env`, then rebuild:

```bash
docker compose -f docker-compose.free.yml up -d --build
```

The rebuild is required because `NEXT_PUBLIC_SOCKET_URL` is inlined into the web
bundle.

### Protect a public demo

The seeded demo account is an owner with a publicly known password. Anyone who
can reach the site can change demo data. If that is not acceptable:

- reset the demo periodically with the seed command, or
- put Caddy basic authentication or Cloudflare Access in front of the site, or
- delete the seeded demo user and register your own account, or
- do not seed at all and create the first real organization through `/register`.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Caddy cannot obtain a certificate | DNS not pointing at the VM, or port 80 blocked | `dig +short $DOMAIN`; open TCP 80 in Oracle security list and `ufw`; `docker compose logs caddy` |
| `502 Bad Gateway` | API or web container unhealthy | `docker compose ps`; `docker compose logs api web` |
| `api` restarts repeatedly | `AUTH_SECRET` missing/too short, database not ready, Redis unavailable | `docker compose logs api migrate postgres redis` |
| Login succeeds but immediately logs out | Using HTTP or IP instead of the HTTPS domain; `WEB_URL` mismatch | Open `https://$DOMAIN`; check `COOKIE_SECURE=true`; check `WEB_URL` |
| CORS error | `WEB_URL` does not exactly match the browser origin | Use one canonical hostname; rebuild if `DOMAIN` changed |
| Socket.IO does not connect | `NEXT_PUBLIC_SOCKET_URL` is stale or wrong protocol | Fix `DOMAIN`; `docker compose up -d --build` |
| Build runs out of memory | Next.js build on a small instance | Add 2 GB swap, or retry with a larger Always Free shape |
| `Out of host capacity` | A1 capacity unavailable in the home region | Try another availability domain or 1 OCPU / 6 GB; retry later |
| Disk fills up | Old images and build cache | `docker system prune -af`; keep backups off-box |
| Seed login fails | Seed not run, or database reset | Run the seed command again |
| Oracle reclaims the instance | Instance looked idle for 7 days | Keep the demo active and monitored; Always Free is not an SLA |

Add swap if the build needs it:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## Security checklist

- SSH key only; restrict port 22 to your IP.
- Do not publish PostgreSQL or Redis ports; the compose file keeps them internal.
- Keep `.env` at mode `600` and out of Git.
- Use a random `AUTH_SECRET` and PostgreSQL password.
- Serve only HTTPS; `COOKIE_SECURE=true`.
- Keep `AI_PROVIDER=mock` unless you have a key and a spending limit.
- Keep `AI_LOG_PROMPTS=false` unless you have reviewed prompt privacy.
- Back up the database and uploads regularly, and copy backups off the VM.
- Apply OS and Docker updates, and reboot after kernel updates.
- Treat this as a demo deployment. Move to managed PostgreSQL/Redis, multiple
  hosts and proper monitoring before handling real customer data.

## Alternatives if Oracle is not possible

- **Google Cloud e2-micro:** always-free `e2-micro` in `us-west1`, `us-central1`
  or `us-east1`, 30 GB disk and 1 GB outbound/month. One GB of RAM is tight for
  the full stack; use Neon free PostgreSQL and Upstash free Redis, and run only
  web, API and worker on the VM. See the
  [GCP free tier](https://cloud.google.com/free/docs/free-cloud-features).
- **Managed free PaaS:** Render free web services and free Key Value exist, and
  Neon/Upstash have permanent free database tiers, but Render does **not** offer
  free background workers, so the BullMQ worker would need a paid instance
  (about $7/month). Free Render PostgreSQL also expires after 30 days.
- **Paid micro-VPS:** if free capacity is not workable, a $4–7/month VPS runs the
  same compose file unchanged. That is still much cheaper than a full AWS
  footprint for a demo.
- **Home server + Cloudflare Tunnel:** if you already have an always-on Linux
  machine and a domain on Cloudflare, the same compose stack runs with no
  inbound ports, no public IP and no port forwarding. See
  [Home server + Cloudflare Tunnel](./home-server-cloudflare.md).

## What this deployment does not include

- High availability, multi-AZ failover or an uptime SLA.
- Managed database backups, point-in-time recovery or replication.
- Real payment, courier, GST or email integrations (still simulated by design).
- A production WAF, DDoS protection or centralized observability.
- Data residency guarantees beyond the chosen Oracle home region.
