#!/usr/bin/env bash
#
# Put VirtuaOps behind a free Tailscale Funnel URL.
#
#   https://<hostname>.<tailnet>.ts.net
#
# Prerequisites:
#   - Tailscale installed and logged in:
#       curl -fsSL https://tailscale.com/install.sh | sudo sh
#       sudo tailscale up --hostname virtuaops
#   - Docker access, the same as deploy-home.sh.
#
# What this does:
#   - publishes Caddy on 127.0.0.1:8080 only
#   - enables Tailscale Funnel for that port
#   - writes the *.ts.net hostname to DOMAIN in .env
#   - rebuilds web/api/worker so the public URL is baked into the web build
#   - verifies https://<host>/health/ready
#
# Usage:
#   ./infra/free/tailscale-funnel.sh
#   ./infra/free/tailscale-funnel.sh --hostname virtuaops --port 8080
#
set -euo pipefail
umask 077

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"

ENV_FILE="$ROOT/.env"
COMPOSE_FILES=(-f docker-compose.free.yml -f docker-compose.home.yml -f docker-compose.tailscale.yml)
TS_HOSTNAME="virtuaops"
TS_PORT=8080
SKIP_VERIFY=0
DOCKER=()
SUDO=()

if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'
  C_BLUE=$'\033[34m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
else
  C_RESET=""
  C_BLUE=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
fi

log() { printf '%s[virtuaops]%s %s\n' "$C_BLUE" "$C_RESET" "$*"; }
ok() { printf '%s[virtuaops]%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%s[virtuaops]%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
die() {
  printf '%s[virtuaops]%s %s\n' "$C_RED" "$C_RESET" "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Put VirtuaOps behind a free Tailscale Funnel URL.

Usage:
  ./infra/free/tailscale-funnel.sh [options]

Options:
  --hostname <name>    Tailscale machine name to use (default: virtuaops).
  --port <port>        Local port for Caddy (default: 8080).
  --skip-verify        Skip the public HTTPS health check.
  --help, -h           Show this help.

Before running this script, install Tailscale and log in once:

  curl -fsSL https://tailscale.com/install.sh | sudo sh
  sudo tailscale up --hostname virtuaops

Tailscale gives you a stable URL such as:

  https://virtuaops.tail1234.ts.net

No domain purchase, router port forwarding or Cloudflare Tunnel is needed.
EOF
}

while (($#)); do
  case "$1" in
    --hostname)
      [[ $# -ge 2 ]] || die "--hostname needs a value"
      TS_HOSTNAME="$2"
      shift 2
      ;;
    --port)
      [[ $# -ge 2 ]] || die "--port needs a value"
      TS_PORT="$2"
      shift 2
      ;;
    --skip-verify)
      SKIP_VERIFY=1
      shift
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    --)
      shift
      break
      ;;
    *)
      die "Unknown option: $1 (use --help)"
      ;;
  esac
done

[[ $# -eq 0 ]] || die "Unexpected argument: $1"
[[ "$TS_PORT" =~ ^[0-9]+$ ]] || die "Invalid port: $TS_PORT"
[[ "$TS_HOSTNAME" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$ ]] ||
  die "Invalid Tailscale hostname: $TS_HOSTNAME"

have() { command -v "$1" >/dev/null 2>&1; }

if [[ $EUID -eq 0 ]]; then
  SUDO=()
else
  SUDO=(sudo)
fi

run_sudo() {
  if ((${#SUDO[@]})); then
    "${SUDO[@]}" "$@"
  else
    "$@"
  fi
}

version_ge() {
  [[ "$(printf '%s\n' "$2" "$1" | sort -V | head -n1)" == "$2" ]]
}

check_repo() {
  local required=(docker-compose.free.yml docker-compose.home.yml docker-compose.tailscale.yml .env)
  local file
  for file in "${required[@]}"; do
    [[ -f "$ROOT/$file" ]] || die "Missing $file. Run the home deployment first."
  done
  ok "Repository files present."
}

setup_docker_access() {
  if docker info >/dev/null 2>&1; then
    DOCKER=(docker)
    ok "Docker is accessible as $USER."
    return
  fi

  if ((${#SUDO[@]} == 0)); then
    die "Docker is installed but the daemon is not reachable."
  fi

  run_sudo docker info >/dev/null 2>&1 ||
    die "Cannot access Docker. Try: sudo usermod -aG docker $USER, then log out and back in."
  DOCKER=(sudo docker)
  warn "Using sudo for Docker in this run."
}

check_compose() {
  "${DOCKER[@]}" compose version >/dev/null 2>&1 || die "The Docker Compose plugin is missing."
  local raw version
  raw="$("${DOCKER[@]}" compose version --short 2>/dev/null || true)"
  version="$(printf '%s\n' "$raw" | head -n1 | tr -d 'v')"
  if [[ -z "$version" ]]; then
    raw="$("${DOCKER[@]}" compose version 2>/dev/null || true)"
    version="$(printf '%s\n' "$raw" | sed -n 's/.*v\{0,1\}\([0-9][0-9.]*\).*/\1/p' | head -n1)"
  fi
  [[ -n "$version" ]] || die "Could not determine the Docker Compose version."
  version_ge "$version" "2.24.0" || die "Docker Compose $version is too old. v2.24 or newer is required."
  ok "Docker Compose $version."
}

check_tailscale() {
  if ! have tailscale; then
    warn "Tailscale is not installed."
    cat <<'EOF'

Run these two commands in a normal terminal, then rerun this script:

  curl -fsSL https://tailscale.com/install.sh | sudo sh
  sudo tailscale up --hostname virtuaops

The second command prints a login URL. Open it and sign in with a free
Tailscale account. Re-run this script when the login finishes.

EOF
    exit 1
  fi

  if ! run_sudo tailscale ip -4 >/dev/null 2>&1; then
    log "Tailscale is not logged in yet."
    log "Open the URL that appears below and sign in with a free Tailscale account."
    run_sudo tailscale up --hostname "$TS_HOSTNAME"
  fi

  local current_name i
  current_name="$(tailscale status --peers=false 2>/dev/null | awk 'NR==1 {print $2}' || true)"
  if [[ -n "$current_name" && "$current_name" != "$TS_HOSTNAME" ]]; then
    log "Renaming this machine from '$current_name' to '$TS_HOSTNAME'..."
    run_sudo tailscale set --hostname "$TS_HOSTNAME" ||
      die "Could not set the Tailscale hostname to $TS_HOSTNAME."

    for ((i = 1; i <= 30; i++)); do
      current_name="$(tailscale status --peers=false 2>/dev/null | awk 'NR==1 {print $2}' || true)"
      [[ "$current_name" == "$TS_HOSTNAME" ]] && break
      sleep 1
    done
    [[ "$current_name" == "$TS_HOSTNAME" ]] ||
      die "Tailscale has not applied the hostname $TS_HOSTNAME yet. Run 'tailscale status' and retry."
  fi

  ok "Tailscale is connected as $TS_HOSTNAME."
}

start_caddy() {
  log "Publishing Caddy on 127.0.0.1:$TS_PORT (the Funnel target)..."
  "${DOCKER[@]}" compose "${COMPOSE_FILES[@]}" up -d caddy

  local i
  for ((i = 1; i <= 60; i++)); do
    if curl -fsS --max-time 5 "http://127.0.0.1:$TS_PORT/health/ready" >/dev/null 2>&1; then
      ok "Caddy is healthy on 127.0.0.1:$TS_PORT."
      return 0
    fi
    sleep 2
  done

  warn "Caddy did not answer on 127.0.0.1:$TS_PORT. Recent logs:"
  "${DOCKER[@]}" compose "${COMPOSE_FILES[@]}" logs --tail=80 caddy || true
  die "Caddy is not ready. Fix the stack before enabling the Funnel."
}

enable_funnel() {
  log "Enabling Tailscale Funnel on port $TS_PORT..."
  warn "If Tailscale prints an approval URL, open it and approve Funnel for this machine."
  warn "This step waits for that approval, so leave this terminal running."

  # Do not capture the output. The first time Funnel is enabled, Tailscale
  # prints an admin-console URL and blocks until it is approved. Capturing
  # stdout hides that URL and looks like a hang.
  if ! run_sudo tailscale funnel --bg --yes "$TS_PORT"; then
    warn "Tailscale could not enable Funnel."
    warn "Open any URL printed above, approve Funnel, then rerun this script."
    exit 1
  fi
}

funnel_url() {
  local output url
  output="$(tailscale funnel status 2>&1 || true)"
  url="$(printf '%s\n' "$output" | grep -oE 'https://[A-Za-z0-9.-]+\.ts\.net(:[0-9]+)?' | head -n1 || true)"
  if [[ -z "$url" ]]; then
    warn "Could not find a *.ts.net URL in the Funnel status:"
    printf '%s\n' "$output"
    die "Run 'tailscale funnel status' and check that Funnel is enabled."
  fi
  printf '%s' "$url"
}

set_domain() {
  local domain="$1"
  if grep -q '^DOMAIN=' "$ENV_FILE"; then
    sed -i "s|^DOMAIN=.*|DOMAIN=$domain|" "$ENV_FILE"
  else
    printf '\nDOMAIN=%s\n' "$domain" >> "$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
}

rebuild_stack() {
  local domain="$1"
  log "Rebuilding web, API and worker for https://$domain ..."
  log "The first rebuild after changing DOMAIN can take 5-20 minutes."
  "${DOCKER[@]}" compose "${COMPOSE_FILES[@]}" up -d --build web api worker
}

verify_public() {
  local url="$1" i
  if [[ $SKIP_VERIFY -eq 1 ]]; then
    log "Skipping the public health check (--skip-verify)."
    return 0
  fi

  log "Waiting for $url/health/ready ..."
  for ((i = 1; i <= 60; i++)); do
    if curl -fsS --max-time 10 "$url/health/ready" >/dev/null 2>&1; then
      ok "Public health check passed: $url/health/ready"
      return 0
    fi
    sleep 3
  done

  warn "Funnel is configured, but the public check did not pass yet."
  warn "Check:"
  warn "  sudo tailscale funnel status"
  warn "  curl -v $url/health/ready"
  warn "  ${DOCKER[*]} compose -f docker-compose.free.yml -f docker-compose.home.yml -f docker-compose.tailscale.yml logs --tail=80 caddy"
}

print_summary() {
  local url="$1"
  printf '\n'
  printf '%sTailscale Funnel is ready.%s\n' "$C_GREEN" "$C_RESET"
  printf '  URL:      %s\n' "$url"
  printf '  Health:   %s/health/ready\n' "$url"
  printf '  Docs:     %s/docs\n' "$url"
  printf '\n'
  printf 'Demo login:\n'
  printf '  Email:    demo@virtuaops.ai\n'
  printf '  Password: VirtuaOps!2026\n'
  printf '\n'
  printf 'Useful commands:\n'
  printf '  sudo tailscale funnel status\n'
  printf '  sudo tailscale funnel --bg --yes %s\n' "$TS_PORT"
  printf '  sudo tailscale funnel off\n'
  printf '  docker compose -f docker-compose.free.yml -f docker-compose.home.yml -f docker-compose.tailscale.yml logs -f\n'
  printf '\n'
  warn "No router ports were opened. The URL is public to anyone who has it."
}

main() {
  log "VirtuaOps Tailscale Funnel setup"
  check_repo
  setup_docker_access
  check_compose
  check_tailscale
  start_caddy
  enable_funnel

  local url domain
  url="$(funnel_url)"
  domain="${url#https://}"

  set_domain "$domain"
  ok "DOMAIN=$domain"
  rebuild_stack "$domain"
  verify_public "$url"
  print_summary "$url"
}

main "$@"
