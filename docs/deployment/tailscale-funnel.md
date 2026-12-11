# Home server + Tailscale Funnel (no domain)

**Status: authored deployment target, not fully verified in this environment.**

This is the no-domain variant of the home-server deployment. It exposes the
complete VirtuaOps stack through a free **Tailscale Funnel** URL:

```text
https://virtuaops.<your-tailnet>.ts.net
```

You do not need to buy a domain, open router ports or create a Cloudflare
Tunnel. Tailscale gives the machine an outbound-only connection and terminates
public HTTPS at its relay. It works behind CGNAT and on a dynamic home IP.

## Why this option

| | Tailscale Funnel |
| --- | --- |
| Monthly hosting cost | **₹0** |
| Domain needed | **No** |
| Inbound router ports | **None** |
| Works behind CGNAT | Yes |
| Stable URL | Yes, while the tailnet and machine name stay the same |
| Worker, WebSockets, Redis, pgvector | Full support |
| Account needed | Free Tailscale account |
| Uptime | Your power, ISP and Tailscale's relay |

Tailscale Funnel is in beta and has non-configurable bandwidth limits. It is
fine for a demo, portfolio or internal trial, not for production traffic with
an SLA.

> **The Funnel URL is public.** Anyone with the link can reach the login page.
> The seeded demo password is public too, so do not put real data in this
> deployment. For a private link, use Tailscale Serve instead of Funnel and
> keep access inside your tailnet.

## Architecture

```text
Browser
  │ HTTPS
  ▼
Tailscale Funnel relay
  │ encrypted Tailscale connection (outbound from the home server)
  ▼
tailscaled on the host
  │ HTTP to 127.0.0.1:8080
  ▼
Caddy :80 (published only on loopback)
  ├── /api/*, /socket.io/*, /health/*, /docs*, /openapi.json ──► api:4000
  └── everything else ─────────────────────────────────────────► web:3000
```

The Compose overlay `docker-compose.tailscale.yml` adds exactly one mapping:

```yaml
services:
  caddy:
    ports:
      - "127.0.0.1:8080:80"
```

Nothing is exposed on the LAN interface, and no router port is opened.

## Requirements

- The home-server stack from [Home server + Cloudflare Tunnel](./home-server-cloudflare.md)
  is already running, or you can run it without a tunnel token for this setup.
- Docker Engine with Compose v2.24+.
- A free Tailscale account.
- `sudo` access to install Tailscale and enable Funnel.
- 4 GB RAM minimum; 8 GB is comfortable.

## One-time setup

### 1. Install Tailscale

```bash
curl -fsSL https://tailscale.com/install.sh | sudo sh
```

### 2. Log in and name the machine

```bash
sudo tailscale up --hostname virtuaops
```

Open the URL that the command prints and sign in with Google, GitHub,
Microsoft or an email address. A free personal tailnet is enough.

Check that the machine is connected:

```bash
tailscale status
tailscale ip -4
```

### 3. Run the Funnel helper

From the repository root:

```bash
./infra/free/tailscale-funnel.sh
```

The script:

1. starts Caddy with `docker-compose.tailscale.yml`, publishing it only on
   `127.0.0.1:8080`;
2. renames the Tailscale machine to `virtuaops` if it still has the OS hostname;
3. enables Funnel on port `8080`;
4. reads the resulting `https://<host>.<tailnet>.ts.net` URL;
5. writes its hostname to `DOMAIN` in `.env`;
6. rebuilds `web`, `api` and `worker` so the public hostname is baked into the
   Next.js build;
7. verifies `https://<host>/health/ready`.

The first time Funnel is enabled, Tailscale prints an approval URL and waits.
Open that URL and approve Funnel (and HTTPS certificates) for this machine. The
helper keeps running and continues automatically once the approval lands. Do
not close the terminal while it waits.

The first rebuild after changing `DOMAIN` can take 5–20 minutes.

### 4. Open the URL

The script prints the URL and the demo login:

```text
Email:    demo@virtuaops.ai
Password: VirtuaOps!2026
```

## Everyday commands

Start the full stack with the Funnel overlay:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  up -d
```

Logs:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  logs -f
```

Funnel status:

```bash
sudo tailscale funnel status
```

Rebuild after a code change:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  up -d --build
```

The URL is stable across reboots as long as the machine keeps the same
Tailscale name and remains in the same tailnet. Funnel configuration persists;
Docker must start with the overlay so port `8080` is published.

## Troubleshooting

### `tailscale-funnel.sh` says Tailscale is not installed

Run the install command from step 1, then rerun the script. The script cannot
install Tailscale itself because the install needs an interactive sudo
password.

### Funnel is not enabled

Run:

```bash
sudo tailscale funnel status
```

If it says `No serve config`, rerun the helper. The first run prints an
approval URL and waits; open it in a browser and approve Funnel and HTTPS
certificates for the `virtuaops` machine. The helper continues by itself after
the approval.

You can also approve it ahead of time in the Tailscale admin console under
**DNS → HTTPS Certificates** and **Access Controls**, or by running:

```bash
sudo tailscale funnel --bg 8080
```

### The URL loads but the app cannot reach the API

Check the loopback target:

```bash
curl -i http://127.0.0.1:8080/health/ready
```

It should return `200` and a JSON body with database and Redis checks. If it
does not, the stack or Caddy is down:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  ps
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  logs --tail=100 caddy api web
```

### Realtime updates do not connect

The Next.js build bakes `NEXT_PUBLIC_SOCKET_URL` from `DOMAIN`. After any
hostname change, rebuild:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  -f docker-compose.tailscale.yml \
  up -d --build web api worker
```

### Turn Funnel off

```bash
sudo tailscale funnel off
```

Then restart the stack without the Tailscale overlay if you no longer need the
loopback port.

## Relationship to Cloudflare Tunnel

You do not need Cloudflare Tunnel for this setup. If the named `cloudflared`
container is still running from the earlier deployment, it is harmless; stop
it to save a little memory:

```bash
docker compose \
  -f docker-compose.free.yml \
  -f docker-compose.home.yml \
  stop cloudflared
```

If you later buy or obtain a domain, switch back to the
[Cloudflare Tunnel runbook](./home-server-cloudflare.md). Remember to update
`DOMAIN` and rebuild the web image.

## Cost

| Item | Cost |
| --- | --- |
| Tailscale personal plan | ₹0 |
| Domain | Not needed |
| Router ports | Not needed |
| Electricity, 5–15 W always on | roughly ₹350–1,050/year at ₹8/kWh |
| Hardware | ₹0 if you already own it |

The only recurring cost is electricity.
