# Home server + Cloudflare Tunnel

**Status: authored deployment target, not deployed or verified in this environment.**

This runbook exposes the same complete stack — Next.js web, Express API,
BullMQ worker, PostgreSQL with pgvector, Redis, uploads and HTTPS — from an
always-on machine on your home network, using **Cloudflare Tunnel** instead of
port forwarding. There is no monthly hosting bill and no cloud account besides
Cloudflare's free plan.

It is the right option when you already have an always-on Linux machine and a
domain on Cloudflare. It is a demo/portfolio deployment: one host, no HA, no
managed backups and no SLA.

> **No domain?** Use the [Tailscale Funnel variant](./tailscale-funnel.md)
> instead. It exposes the same stack on a free `*.ts.net` URL without buying a
> domain or opening router ports.

## Why this option

| | Home server + Cloudflare Tunnel |
| --- | --- |
| Monthly hosting cost | **₹0** |
| Inbound ports on the router | **None** |
| Works behind CGNAT / dynamic IP | Yes |
| Worker, WebSockets, Redis, pgvector | Full support |
| Needs a domain on Cloudflare | Yes, for a stable hostname |
| Needs a credit card | No |
| Uptime | Your power and ISP |

Cloudflare Tunnel is an outbound-only connection: `cloudflared` dials out to
Cloudflare, and Cloudflare forwards requests for your hostname back through
that connection. The router never accepts an inbound connection, so there is
no port forwarding, no public IP and no dynamic-DNS client.

## What it costs

| Item | Cost |
| --- | --- |
| Cloudflare Tunnel and Cloudflare Free plan | ₹0 |
| Domain already on Cloudflare | ₹0 |
| New domain | about ₹700–1,200/year |
| Electricity, 5–15 W always on | roughly ₹350–1,050/year at ₹8/kWh |
| Hardware | ₹0 if you already own it |

So it is genuinely free if you already have the machine and the domain. The
electricity is the only recurring cost.

## Requirements

- **Machine:** x86_64 mini PC, old desktop/laptop, or Raspberry Pi 5 with 8 GB.
  - 4 GB RAM minimum; 8 GB is comfortable.
  - 2+ CPU cores.
  - 20 GB free disk.
  - 64-bit Linux, ideally Ubuntu Server 24.04 LTS or Debian 12.
- **Network:** any home connection. Wired Ethernet is preferable, but Wi-Fi
  works. The machine must stay powered on and must not suspend.
- **Cloudflare:** a free account and a domain using Cloudflare's nameservers.
  A subdomain of a domain already on Cloudflare is fine. Most free subdomain
  services (DuckDNS, js.org, is-a.dev) manage DNS themselves and cannot be
  added as a Cloudflare zone; you need a domain you control, or a free service
  that lets you delegate NS records to Cloudflare.
- **Software:** Docker Engine with the Compose plugin, v2.24 or newer (the
  overlay uses the `!reset` and `!override` tags).
- **Optional:** a small UPS. A power cut is the most common cause of downtime.

ARM64 is supported: the Node, PostgreSQL/pgvector, Redis, Caddy and
cloudflared images all publish ARM64 builds. The Next.js build is slower on a
Pi, which is why 8 GB is recommended.

## Architecture

```text
Browser
  │ HTTPS
  ▼
Cloudflare edge  ── outbound tunnel ──  cloudflared (container)
                                              │ HTTP, private Docker network
                                              ▼
                                            Caddy :80
                                              ├── /api/*, /socket.io/*,
                                              │   /health/*, /docs*,
                                              │   /openapi.json  ──► api:4000
                                              └── everything else ──► web:3000

api ──► postgres (pgvector)   worker ──► redis
  └───► redis                   └──────► postgres
```

Only `cloudflared` talks to the Internet, and only outbound. PostgreSQL, Redis,
the API and the web server stay on the private Compose network. Caddy does not
publish ports 80/443; the tunnel overlay removes the base file's port mappings.

## 1. Prepare the host

Install Docker from Docker's repository, not the distribution's old package:

```bash
sudo apt update
sudo apt full-upgrade -y
sudo apt install -y ca-certificates curl git ufw

curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker        # or log out and back in
```

Verify the Compose version and that Docker starts on boot:

```bash
docker version
docker compose version        # must be v2.24 or newer
systemctl is-enabled docker
```

On a laptop, stop it from suspending:

```bash
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
```

Add swap if the machine has 4 GB or less. The Next.js build is the memory peak:

```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Do **not** open ports 80/443 on the router or the host firewall. The tunnel is
outbound-only. Keep SSH available only on your LAN, or reach the host through
Tailscale if you need remote administration. A minimal firewall is:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 192.168.0.0/16 to any port 22 proto tcp
sudo ufw enable
```

Adjust the SSH source to your LAN. If you use Tailscale, allow SSH on the
Tailscale interface instead.

`cloudflared` uses outbound UDP 7844 (QUIC), with an automatic fallback to TCP
7844. Normal outbound-allowed home networks need no change.

## 2. Put the domain on Cloudflare

1. In the Cloudflare dashboard, choose **Add a site** and enter your domain.
2. Select the **Free** plan.
3. Change the nameservers at your registrar to the two Cloudflare nameservers.
4. Wait until the zone status is **Active**.

The domain does not have to be registered with Cloudflare; it only has to use
Cloudflare's nameservers. If you do not own a domain, see
[Quick tunnel (testing only)](#quick-tunnel-testing-only) — a named tunnel
requires a Cloudflare zone.

You do **not** need to create a DNS record manually. Adding the public
hostname to the tunnel creates a proxied `CNAME` automatically.

## 3. Clone and configure the repository

```bash
git clone <your-repository-url> virtuaops
cd virtuaops

cp infra/free/env.example .env
chmod 600 .env
```

Generate secrets:

```bash
openssl rand -base64 48     # AUTH_SECRET
openssl rand -hex 24        # POSTGRES_PASSWORD
```

Edit `.env` and set at least:

```dotenv
# Must exactly match the public hostname you add to the tunnel.
DOMAIN=virtuaops.example.com

POSTGRES_USER=virtuaops
POSTGRES_PASSWORD=<output of openssl rand -hex 24>
POSTGRES_DB=virtuaops

AUTH_SECRET=<output of openssl rand -base64 48>
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
COOKIE_DOMAIN=
COOKIE_SECURE=true

# Keep the demo free and offline. Set to nvidia only if you add a key.
AI_PROVIDER=mock
EMBEDDING_PROVIDER=local-hash

# Filled in after creating the tunnel (step 4).
CLOUDFLARE_TUNNEL_TOKEN=
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=/app/.data/uploads
```

Notes:

- `DOMAIN` has no `https://` and no trailing slash.
- If `AUTH_SECRET` or the tunnel token contains `#`, spaces or quotes, wrap the
  value in single quotes.
- `COOKIE_SECURE=true` is correct because visitors use HTTPS at Cloudflare's
  edge.
- Do not commit `.env`; it is already in `.gitignore`.

## 4. Create the tunnel

In the Cloudflare dashboard:

1. Go to **Zero Trust → Networks → Tunnels**. (Some accounts show this under
   **Networking → Tunnels**.)
2. Select **Create a tunnel**, choose **Cloudflared**, and name it
   `virtuaops-home`.
3. On the install page, copy the **token** from the command shown. You do not
   need to install cloudflared on the host; the Compose overlay runs it in a
   container.
4. Add a **Public hostname**:
   - **Subdomain:** `virtuaops` (or your choice)
   - **Domain:** your Cloudflare zone
   - **Path:** leave empty
   - **Service type:** `HTTP`
   - **URL:** `http://caddy:80`
5. Save. Cloudflare creates the proxied DNS record automatically.

The service URL must be `http://caddy:80`, not `http://localhost:80`.
`cloudflared` runs inside the Compose network, where `caddy` is the service
name. If you point it at `localhost`, it will look inside its own container and
fail.

Keep the generated DNS record **proxied** (orange cloud). A DNS-only record
bypasses Cloudflare's edge and will not reach the tunnel.

Put the token in `.env`:

```dotenv
CLOUDFLARE_TUNNEL_TOKEN='<token from the dashboard>'
```

The tunnel token is a secret. Anyone with it can run a connector for your
tunnel. Rotate it by deleting the tunnel and creating a new one if it leaks.

Leave the zone's **SSL/TLS → Overview** mode at **Automatic** (or **Full
(Strict)**). The zone mode is separate from the tunnel route. Do **not** choose
**Flexible**, and do **not** point the tunnel at an origin that redirects HTTP
to HTTPS — the tunnel route uses plain HTTP to Caddy, so that would cause a
redirect loop. The included `Caddyfile.tunnel` serves plain HTTP on port 80
inside the Docker network for exactly this reason.

## 5. Build and start

From the repository root:

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml up -d --build
```

The first build takes roughly 5–20 minutes depending on CPU. It builds one
image used by the migration runner, API, worker and web app.

Watch the startup:

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml ps
docker compose -f docker-compose.free.yml -f docker-compose.home.yml logs -f cloudflared caddy api web
```

What to expect:

- `postgres` and `redis` become healthy.
- `migrate` runs the Prisma migrations and exits with code 0. This is normal.
- `api`, `worker` and `web` stay running.
- `caddy` starts without publishing ports.
- `cloudflared` logs **Registered tunnel connection** (usually four times).
  That means the tunnel is connected; it does not by itself prove Caddy and
  the app are healthy.

Confirm that nothing is listening publicly on the application ports:

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml ps --format 'table {{.Service}}\t{{.Ports}}'
sudo ss -tlnp | grep -E ':(80|443|3000|4000|5432|6379)\b' || echo 'no app ports exposed'
```

The `Ports` column for `caddy` should be empty, and the `ss` command should
find nothing. PostgreSQL and Redis are internal either way.

## 6. Load the demo data

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml \
  --profile tools run --rm seed
```

This resets the three seeded demo organizations and their data. Never run it
against a database that contains real work.

Demo login:

- Email: `demo@virtuaops.ai`
- Password: `VirtuaOps!2026`

The password is public in the repository. If the site is public, reset the
seed periodically, put Cloudflare Access in front of it, or register your own
account instead of seeding.

## 7. Verify

Run these from any machine:

```bash
DOMAIN=virtuaops.example.com   # replace with your hostname
curl -sS -o /dev/null -w 'web: %{http_code}\n' "https://$DOMAIN"
curl -sS "https://$DOMAIN/health/ready"
curl -sS "https://$DOMAIN/health/version"
```

`/health/ready` should return `"status":"ready"` with PostgreSQL and Redis both
`ok`. Then check the interactive paths:

1. Open `https://<your-hostname>` and sign in with the demo account.
2. Open the browser devtools → **Network → WS**. There should be a
   `wss://<your-hostname>/socket.io/...` connection with status **101**.
3. Open the app in two tabs or two browsers. Create or update a ticket in one;
   the other should update without a refresh.
4. Upload a small file in the knowledge section (the API limit is 10 MB).
5. Run an AI investigation and approve the proposed resolution. With
   `AI_PROVIDER=mock`, this is deterministic and needs no API key.
6. Reload the page and confirm the session survives. The refresh cookie is
   `HttpOnly`, `Secure` and same-origin.

## Operations

### Start, stop and restart

```bash
# Start after a reboot (also happens automatically)
docker compose -f docker-compose.free.yml -f docker-compose.home.yml up -d

# Restart one service after a config change
docker compose -f docker-compose.free.yml -f docker-compose.home.yml restart api worker web caddy cloudflared

# Stop containers but keep all data
docker compose -f docker-compose.free.yml -f docker-compose.home.yml stop

# Stop and remove containers; named volumes are kept
docker compose -f docker-compose.free.yml -f docker-compose.home.yml down
```

Never use `down -v` unless you intend to delete PostgreSQL, Redis, uploads and
Caddy state.

`restart: unless-stopped` and the enabled Docker service bring the stack back
after a power cut or reboot. `cloudflared` reconnects on its own when the
Internet returns.

### Logs

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml logs -f --tail=100
docker compose -f docker-compose.free.yml -f docker-compose.home.yml logs -f cloudflared
docker compose -f docker-compose.free.yml -f docker-compose.home.yml logs -f api worker
```

### Update the deployment

```bash
# Back up first (see below)
git pull --ff-only
docker compose -f docker-compose.free.yml -f docker-compose.home.yml up -d --build
```

The `migrate` service applies new Prisma migrations before the API and worker
start. Rebuilding is required after changing `DOMAIN`, because
`NEXT_PUBLIC_SOCKET_URL` is compiled into the browser bundle.

### Back up the database and uploads

Back up both: the database holds tickets, orders and knowledge metadata; the
uploads volume holds the files.

The repository includes a small script that runs both commands:

```bash
chmod +x infra/free/backup-home.sh
./infra/free/backup-home.sh
```

Or run them manually:

```bash
mkdir -p backups

docker compose -f docker-compose.free.yml -f docker-compose.home.yml exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' \
  | gzip > "backups/db-$(date +%F).sql.gz"

docker run --rm \
  -v virtuaops-free_uploads:/data:ro \
  -v "$PWD/backups:/backup" \
  alpine tar czf "/backup/uploads-$(date +%F).tgz" -C /data .
```

Copy `backups/` to another machine or a free object store (for example
Backblaze B2's free allowance) after each run. A backup that only exists on the
same disk is not a backup. A simple daily cron entry is enough:

```cron
15 3 * * * cd /home/youruser/virtuaops && ./infra/free/backup-home.sh
```

### Restore

Stop the writers, restore, then start them again. Replace `<db-file>` and
`<uploads-file>` with the actual filenames from `backups/`:

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml stop api worker

gunzip -c backups/<db-file>.sql.gz \
  | docker compose -f docker-compose.free.yml -f docker-compose.home.yml exec -T postgres \
      sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

docker run --rm \
  -v virtuaops-free_uploads:/data \
  -v "$PWD/backups:/backup" \
  alpine sh -c 'tar xzf /backup/<uploads-file>.tgz -C /data'

docker compose -f docker-compose.free.yml -f docker-compose.home.yml start api worker
```

### Reset the public demo

```bash
docker compose -f docker-compose.free.yml -f docker-compose.home.yml \
  --profile tools run --rm seed
```

### Housekeeping

Build cache and old images are the usual disk hogs:

```bash
docker system df
docker system prune -af
docker builder prune -af
```

Do not prune volumes unless you have a verified backup.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Cloudflare **1033** / tunnel offline | `cloudflared` not connected | `logs cloudflared`; check outbound access; restart the service; check the token |
| **502 Bad Gateway** through the tunnel | Caddy, API or web unhealthy | `ps`; `logs caddy api web`; wait for health checks |
| **Redirect loop** | Base `Caddyfile` (auto-HTTPS) is mounted instead of `Caddyfile.tunnel` | Confirm the overlay is being used and mounts `infra/free/Caddyfile.tunnel` |
| Login succeeds, then logs out | `DOMAIN` does not match the public hostname, or the site is opened over HTTP | Use the exact HTTPS hostname; `COOKIE_SECURE=true`; rebuild |
| CORS error | `WEB_URL`/`DOMAIN` mismatch | Make `DOMAIN` exactly equal to the hostname; rebuild after changing it |
| Socket.IO does not connect | Stale `NEXT_PUBLIC_SOCKET_URL` baked into the web build | Fix `DOMAIN`; `up -d --build` |
| `!reset` or `!override` parse error | Docker Compose older than v2.24 | Upgrade the Compose plugin |
| `ports` still contains 80/443 | The overlay was not passed with `-f` | Use both `-f` flags in every command |
| Build killed / OOM | Less than 4 GB RAM | Add 4 GB swap, stop other services, retry |
| `permission denied` on the Docker socket | User not in the `docker` group | `sudo usermod -aG docker $USER`, then log out/in |
| Disk full | Build cache and old images | `docker system prune -af`; keep backups off-box |
| Upload fails above 10 MB | Application limit, not the tunnel | Expected; the API allows 10 MB |
| Cloudflare **524** | A single request took over 100 seconds | Keep `AI_PROVIDER=mock` for the demo; long real inference should stream |
| Tunnel reconnects after ISP reboot | Normal | Wait for Wi-Fi/Ethernet and for `cloudflared` to reconnect |

## Limits and honest caveats

- **Home ISP is the availability target.** Power, router or ISP outages take
  the site down. There is no SLA and no redundancy.
- **One host, one PostgreSQL, one Redis.** No failover, no managed backups, no
  point-in-time recovery.
- **Cloudflare terminates TLS.** Cloudflare can see decrypted traffic at its
  edge. That is normal for any Cloudflare-proxied site, but do not treat this
  as end-to-end encrypted hosting.
- **Cloudflare Free request limits:** 100 MB request body (the app caps uploads
  at 10 MB), a 100-second 524 timeout for non-streaming requests, and no
  uptime SLA. WebSockets are supported on the free plan.
- **A named tunnel needs a domain on Cloudflare.** A new domain is the only
  likely cash cost. DuckDNS cannot be used as a named-tunnel zone because it is
  not a registrable Cloudflare zone.
- **Keep the host awake.** Disable suspend and sleep, and do not let the disk
  fill up.
- **The demo credentials are public.** Do not put real customer data in a
  seeded deployment. Protect it with Cloudflare Access or reset it regularly.
- **Uploads are on local disk.** They survive container restarts but not disk
  loss. Back them up with the database.

## Quick tunnel (testing only)

Cloudflare's quick tunnel (`cloudflared tunnel --url ...`) needs no account or
domain, but it is **not suitable for this app**:

- the public hostname changes every time the tunnel restarts, and the web build
  bakes `NEXT_PUBLIC_SOCKET_URL` into the browser bundle;
- quick tunnels have a 200 concurrent request limit;
- quick tunnels do not support Server-Sent Events, which the optional AI
  streaming path may use.

Use a named tunnel for anything you want to bookmark, demo or use with
WebSockets. A quick tunnel is fine for a throwaway HTTP smoke test of a static
page, not for the full VirtuaOps stack.

## What this deployment does not include

- High availability or multiple hosts.
- Managed database backups, replication or point-in-time recovery.
- A production WAF, DDoS SLA or centralized observability.
- Real payment, courier, GST or email integrations (still simulated by design).
- Data residency guarantees. Traffic passes through Cloudflare's global edge
  and runs from your home location.

For the Oracle Always Free VM runbook, see
[Free single-VM deployment](./free-vps.md).
