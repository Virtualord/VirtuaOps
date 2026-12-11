#!/usr/bin/env bash
#
# One-command deployment for a home server behind Cloudflare Tunnel.
#
#   ./infra/free/deploy-home.sh
#
# What it automates:
#   - Docker / Compose prerequisite checks (optional Docker install)
#   - .env creation with generated AUTH_SECRET and POSTGRES_PASSWORD
#   - hostname and tunnel-token collection
#   - docker compose up --build with the home-server overlay
#   - health checks, optional demo seed, optional daily backup cron
#   - end-to-end HTTPS check through Cloudflare
#
# The one step a script cannot do for you is log in to your Cloudflare account
# and create the tunnel. The script prints the exact dashboard steps and waits
# for the connector token.
#
# Non-interactive example:
#   ./infra/free/deploy-home.sh --yes \
#     --domain virtuaops.example.com \
#     --tunnel-token '<token>' \
#     --seed --skip-verify
#
# Validate without changing anything:
#   ./infra/free/deploy-home.sh --check \
#     --domain virtuaops.example.com \
#     --tunnel-token '<token>'

set -euo pipefail
umask 077

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"

ENV_FILE="$ROOT/.env"
ENV_TEMPLATE="$ROOT/infra/free/env.example"
COMPOSE_FILES=(-f docker-compose.free.yml -f docker-compose.home.yml)

DOMAIN=""
TUNNEL_TOKEN=""
ASSUME_YES=0
DO_SEED=""
DO_CRON=""
INSTALL_DOCKER=0
SKIP_VERIFY=0
CHECK_ONLY=0
DOCKER=()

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

on_error() {
  local status=$?
  printf "[virtuaops] failed at line %s (exit %s)\n" "${BASH_LINENO[0]:-unknown}" "$status" >&2
}
trap on_error ERR

usage() {
  cat <<'EOF'
Deploy VirtuaOps on a home server behind Cloudflare Tunnel.

Usage:
  ./infra/free/deploy-home.sh [options]

Options:
  --domain <hostname>       Public hostname, for example virtuaops.example.com.
                            Must be a zone on Cloudflare.
  --tunnel-token <token>    Cloudflare Tunnel connector token.
  --seed                    Load the demo data (resets the demo organizations).
  --no-seed                 Skip the demo data.
  --cron                    Install a daily 03:15 backup cron entry.
  --no-cron                 Do not install a backup cron entry.
  --install-docker          Allow installing Docker if it is missing.
  --skip-verify             Skip the public HTTPS health check.
  --yes, -y                 Non-interactive. Requires --domain and a token
                            (or an existing .env with them).
  --check                   Validate prerequisites and exit without changes.
  --help, -h                Show this help.

Interactive mode prompts for the hostname, tunnel token, demo seed and backup
cron. The tunnel itself is created once in the Cloudflare dashboard:

  Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared
  Public hostname: <your domain>
  Service: HTTP > http://caddy:80

The script then starts the stack and verifies https://<domain>/health/ready.
EOF
}

# ---------------------------------------------------------------------------
# Arguments
# ---------------------------------------------------------------------------

while (($#)); do
  case "$1" in
    --domain)
      [[ $# -ge 2 ]] || die "--domain needs a value"
      DOMAIN="$2"
      shift 2
      ;;
    --tunnel-token)
      [[ $# -ge 2 ]] || die "--tunnel-token needs a value"
      TUNNEL_TOKEN="$2"
      shift 2
      ;;
    --seed)
      DO_SEED=1
      shift
      ;;
    --no-seed)
      DO_SEED=0
      shift
      ;;
    --cron)
      DO_CRON=1
      shift
      ;;
    --no-cron)
      DO_CRON=0
      shift
      ;;
    --install-docker)
      INSTALL_DOCKER=1
      shift
      ;;
    --skip-verify)
      SKIP_VERIFY=1
      shift
      ;;
    --yes | -y)
      ASSUME_YES=1
      shift
      ;;
    --check)
      CHECK_ONLY=1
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

if [[ $CHECK_ONLY -eq 0 && $ASSUME_YES -eq 0 && ! -t 0 ]]; then
  die "No interactive terminal. Use --yes with --domain and --tunnel-token."
fi

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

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
  # true when $1 >= $2
  [[ "$(printf '%s\n' "$2" "$1" | sort -V | head -n1)" == "$2" ]]
}

get_env() {
  local key="$1" value=""
  [[ -f "$ENV_FILE" ]] || {
    printf ''
    return 0
  }
  value="$(KEY="$key" awk '
    index($0, ENVIRON["KEY"] "=") == 1 {
      sub(/^[^=]*=/, "")
      v = $0
      found = 1
    }
    END { if (found) print v }
  ' "$ENV_FILE")"
  if [[ ${#value} -ge 2 ]]; then
    if [[ "${value:0:1}" == "'" && "${value: -1}" == "'" ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "${value:0:1}" == '"' && "${value: -1}" == '"' ]]; then
      value="${value:1:${#value}-2}"
    fi
  fi
  printf '%s' "$value"
}

set_env() {
  local key="$1" value="$2"
  KEY="$key" VALUE="$value" awk '
    index($0, ENVIRON["KEY"] "=") == 1 {
      print ENVIRON["KEY"] "=" ENVIRON["VALUE"]
      found = 1
      next
    }
    { print }
    END { if (!found) print ENVIRON["KEY"] "=" ENVIRON["VALUE"] }
  ' "$ENV_FILE" > "$ENV_FILE.tmp"
  mv "$ENV_FILE.tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
}

write_env() {
  local key="$1" value="$2"
  if [[ "$value" == *$'\n'* || "$value" == *"'"* ]]; then
    die "The value for $key contains a newline or single quote. Set it manually in .env."
  fi
  if [[ "$value" =~ [[:space:]#$] ]]; then
    warn "The value for $key contains a space, # or \$; writing it single-quoted."
    set_env "$key" "'$value'"
  else
    set_env "$key" "$value"
  fi
}

normalize_domain() {
  local domain="$1"
  domain="${domain#http://}"
  domain="${domain#https://}"
  domain="${domain%%/*}"
  domain="${domain%.}"
  printf '%s' "${domain,,}"
}

validate_domain() {
  [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]
}

normalize_token() {
  local token="$1"
  token="${token%$'\r'}"
  token="${token#\'}"
  token="${token%\'}"
  token="${token#\"}"
  token="${token%\"}"
  printf '%s' "$token"
}

# ---------------------------------------------------------------------------
# Prerequisite checks
# ---------------------------------------------------------------------------

check_repo() {
  local required=(
    docker-compose.free.yml
    docker-compose.home.yml
    infra/free/Caddyfile.tunnel
    infra/free/env.example
  )
  local file
  for file in "${required[@]}"; do
    [[ -f "$ROOT/$file" ]] || die "Missing $file. Run this script from the VirtuaOps repository."
  done
  ok "Repository files present."
}

check_basic_commands() {
  local missing=() cmd
  for cmd in curl openssl awk sed grep sort head; do
    have "$cmd" || missing+=("$cmd")
  done
  if ((${#missing[@]} == 0)); then
    return
  fi
  if [[ $CHECK_ONLY -eq 1 ]]; then
    die "Missing required commands: ${missing[*]}"
  fi
  have apt-get || die "Missing required commands: ${missing[*]}. Install them and rerun."
  log "Installing missing packages: ${missing[*]}"
  run_sudo apt-get update -qq
  run_sudo apt-get install -y "${missing[@]}"
}

check_os() {
  [[ "$(uname -s)" == "Linux" ]] || die "This script targets Linux."
  case "$(uname -m)" in
    x86_64 | amd64 | aarch64 | arm64) ;;
    *) warn "Untested architecture: $(uname -m). The images may not be available." ;;
  esac
  ok "Linux $(uname -m)."
}

install_docker() {
  have apt-get || die "Automatic Docker install supports Debian/Ubuntu only. Install Docker Engine + Compose v2.24+ manually."
  log "Installing Docker Engine and the Compose plugin from get.docker.com..."
  curl -fsSL https://get.docker.com | run_sudo sh
  run_sudo systemctl enable --now docker 2>/dev/null || warn "Could not enable Docker with systemd; start it manually if needed."
  local target="${SUDO_USER:-$USER}"
  if [[ "$target" != "root" ]]; then
    run_sudo usermod -aG docker "$target" || true
  fi
  ok "Docker installed. Group changes apply after a new login; this run can use sudo."
}

setup_docker_access() {
  if [[ $CHECK_ONLY -eq 0 ]] && ! docker info >/dev/null 2>&1 && have systemctl; then
    run_sudo systemctl start docker 2>/dev/null || true
  fi

  if docker info >/dev/null 2>&1; then
    DOCKER=(docker)
    ok "Docker is accessible as $USER."
    return
  fi

  if ((${#SUDO[@]} == 0)); then
    die "Docker is installed but the daemon is not reachable."
  fi

  if [[ $ASSUME_YES -eq 1 ]]; then
    sudo -n docker info >/dev/null 2>&1 ||
      die "Docker needs sudo with a password. Run this script interactively once."
    DOCKER=(sudo docker)
    warn "Using sudo for Docker in this run. Log out and back in to use Docker without sudo."
    return
  fi

  log "The Docker socket needs elevated access for this session."
  sudo docker info >/dev/null 2>&1 ||
    die "Cannot access Docker. Try: sudo usermod -aG docker $USER, then log out and back in."
  DOCKER=(sudo docker)
  warn "Using sudo for Docker in this run. Log out and back in to use Docker without sudo."
}

ensure_docker() {
  if [[ $CHECK_ONLY -eq 1 ]] && ! have docker; then
    die "Docker is not installed."
  fi
  if have docker; then
    :
  elif [[ $INSTALL_DOCKER -eq 1 ]]; then
    install_docker
  elif [[ $CHECK_ONLY -eq 1 ]]; then
    die "Docker is not installed."
  elif [[ $ASSUME_YES -eq 1 ]]; then
    die "Docker is not installed. Rerun with --install-docker or install it first."
  else
    local answer
    read -rp "Docker is not installed. Install it now? [y/N]: " answer
    if [[ "$answer" =~ ^[Yy] ]]; then
      install_docker
    else
      die "Docker is required. Install it and rerun."
    fi
  fi
  setup_docker_access
}

ensure_compose() {
  if "${DOCKER[@]}" compose version >/dev/null 2>&1; then
    return
  fi
  if [[ $CHECK_ONLY -eq 1 ]]; then
    die "The Docker Compose plugin is missing."
  fi

  local install=0
  if [[ $INSTALL_DOCKER -eq 1 ]]; then
    install=1
  elif [[ $ASSUME_YES -eq 0 ]]; then
    local answer
    read -rp "The Docker Compose plugin is missing. Install it? [Y/n]: " answer
    [[ -z "$answer" || "$answer" =~ ^[Yy] ]] && install=1
  fi

  if [[ $install -eq 1 ]]; then
    have apt-get || die "Install Docker Compose v2.24+ manually."
    run_sudo apt-get update -qq
    run_sudo apt-get install -y docker-compose-plugin
  else
    die "Docker Compose v2.24+ is required."
  fi

  "${DOCKER[@]}" compose version >/dev/null 2>&1 || die "Compose is still unavailable after installation."
}

check_compose_version() {
  local raw version
  raw="$("${DOCKER[@]}" compose version --short 2>/dev/null || true)"
  version="$(printf '%s\n' "$raw" | head -n1 | tr -d 'v')"
  if [[ -z "$version" ]]; then
    raw="$("${DOCKER[@]}" compose version 2>/dev/null || true)"
    version="$(printf '%s\n' "$raw" | sed -n 's/.*v\{0,1\}\([0-9][0-9.]*\).*/\1/p' | head -n1)"
  fi
  [[ -n "$version" ]] || die "Could not determine the Docker Compose version."
  version_ge "$version" "2.24.0" ||
    die "Docker Compose $version is too old. v2.24 or newer is required for !reset and !override."
  ok "Docker Compose $version."
}

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

ensure_env_file() {
  if [[ ! -f "$ENV_FILE" ]]; then
    log "Creating .env from infra/free/env.example..."
    cp "$ENV_TEMPLATE" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    return
  fi
  local backup
  backup="$ENV_FILE.bak.$(date +%Y%m%d-%H%M%S)"
  cp -p "$ENV_FILE" "$backup"
  chmod 600 "$backup"
  log "Backed up existing .env to $(basename "$backup")."
}

resolve_domain() {
  local current
  current="$(normalize_domain "$(get_env DOMAIN)")"
  if [[ -n "$current" && "$current" == "virtuaops-demo.duckdns.org" ]]; then
    current=""
  fi

  if [[ -n "$DOMAIN" ]]; then
    DOMAIN="$(normalize_domain "$DOMAIN")"
  elif [[ -n "$current" ]]; then
    if [[ $ASSUME_YES -eq 1 || $CHECK_ONLY -eq 1 ]]; then
      DOMAIN="$current"
    else
      local answer
      read -rp "Public hostname [$current]: " answer
      DOMAIN="$(normalize_domain "${answer:-$current}")"
    fi
  elif [[ $ASSUME_YES -eq 1 || $CHECK_ONLY -eq 1 ]]; then
    die "Set --domain or add DOMAIN to .env."
  else
    while :; do
      read -rp "Public hostname (for example virtuaops.example.com): " DOMAIN
      DOMAIN="$(normalize_domain "$DOMAIN")"
      validate_domain "$DOMAIN" && break
      warn "That is not a valid public hostname."
    done
  fi

  validate_domain "$DOMAIN" || die "Invalid hostname: $DOMAIN"
  if [[ "$DOMAIN" == *.duckdns.org ]]; then
    warn "DuckDNS hostnames generally cannot be a named Cloudflare Tunnel zone. Use a domain on Cloudflare or a delegated subdomain."
  fi
  ok "Hostname: https://$DOMAIN"
}

show_tunnel_instructions() {
  cat <<EOF

Create the tunnel once in the Cloudflare dashboard:

  1. Open https://one.dash.cloudflare.com/ and sign in.
  2. Go to Networks > Tunnels > Create a tunnel.
  3. Choose Cloudflared and name it virtuaops-home.
  4. Add a public hostname:
       Hostname: $DOMAIN
       Service type: HTTP
       URL: http://caddy:80
  5. Copy the connector token from the install command.

The DNS record must stay proxied (orange cloud). The script starts the stack
after you paste the token and verifies the route when it comes up.

EOF
}

resolve_token() {
  local current
  current="$(normalize_token "$(get_env CLOUDFLARE_TUNNEL_TOKEN)")"

  if [[ -n "$TUNNEL_TOKEN" ]]; then
    TUNNEL_TOKEN="$(normalize_token "$TUNNEL_TOKEN")"
  elif [[ -n "$current" ]]; then
    if [[ $ASSUME_YES -eq 1 || $CHECK_ONLY -eq 1 ]]; then
      TUNNEL_TOKEN="$current"
    else
      local answer
      read -rp "A tunnel token already exists. Keep it? [Y/n]: " answer
      if [[ -z "$answer" || "$answer" =~ ^[Yy] ]]; then
        TUNNEL_TOKEN="$current"
      fi
    fi
  fi

  if [[ -z "$TUNNEL_TOKEN" ]]; then
    [[ $ASSUME_YES -eq 1 || $CHECK_ONLY -eq 1 ]] &&
      die "Set --tunnel-token or add CLOUDFLARE_TUNNEL_TOKEN to .env."
    show_tunnel_instructions
    while :; do
      read -rsp "Paste the tunnel token: " TUNNEL_TOKEN
      printf '\n'
      TUNNEL_TOKEN="$(normalize_token "$TUNNEL_TOKEN")"
      [[ -n "$TUNNEL_TOKEN" ]] && break
      warn "The token cannot be empty."
    done
  fi

  if [[ "$TUNNEL_TOKEN" == *" "* ]]; then
    die "The token contains spaces. Paste only the token, not the whole install command."
  fi
  ((${#TUNNEL_TOKEN} >= 20)) || die "That tunnel token looks too short."
  ok "Tunnel token received (hidden)."
}

generate_and_write_env() {
  local auth_secret pg_password ai_provider
  auth_secret="$(get_env AUTH_SECRET)"
  pg_password="$(get_env POSTGRES_PASSWORD)"
  ai_provider="$(get_env AI_PROVIDER)"

  if [[ -z "$auth_secret" || "$auth_secret" == *replace-with* || ${#auth_secret} -lt 32 ]]; then
    auth_secret="$(openssl rand -base64 48)"
    log "Generated AUTH_SECRET."
  fi

  if [[ -z "$pg_password" || "$pg_password" == *replace-with* ]]; then
    pg_password="$(openssl rand -hex 24)"
    log "Generated POSTGRES_PASSWORD."
  elif [[ ! "$pg_password" =~ ^[A-Za-z0-9]+$ ]]; then
    warn "POSTGRES_PASSWORD contains non-alphanumeric characters. If the database is new, consider a hex password to avoid URL-encoding issues."
  fi

  if [[ -z "$ai_provider" ]]; then
    ai_provider="mock"
  fi

  write_env DOMAIN "$DOMAIN"
  write_env AUTH_SECRET "$auth_secret"
  write_env POSTGRES_PASSWORD "$pg_password"
  write_env CLOUDFLARE_TUNNEL_TOKEN "$TUNNEL_TOKEN"
  write_env COOKIE_SECURE "true"
  write_env AI_PROVIDER "$ai_provider"
  chmod 600 "$ENV_FILE"
  ok "Wrote $ENV_FILE (secrets are not printed)."
}

resolve_seed() {
  if [[ -n "$DO_SEED" ]]; then
    return
  fi
  if [[ $ASSUME_YES -eq 1 ]]; then
    DO_SEED=0
    return
  fi
  local answer
  read -rp "Load the demo data? This resets the three demo organizations. [Y/n]: " answer
  if [[ -z "$answer" || "$answer" =~ ^[Yy] ]]; then
    DO_SEED=1
  else
    DO_SEED=0
  fi
}

resolve_cron() {
  if [[ -n "$DO_CRON" ]]; then
    return
  fi
  if [[ $ASSUME_YES -eq 1 ]]; then
    DO_CRON=0
    return
  fi
  if ! have crontab; then
    DO_CRON=0
    return
  fi
  if ! docker info >/dev/null 2>&1; then
    warn "Docker needs sudo in this session; skipping the backup cron prompt. Log out/in and rerun with --cron."
    DO_CRON=0
    return
  fi
  local answer
  read -rp "Install a daily backup cron at 03:15? [y/N]: " answer
  if [[ "$answer" =~ ^[Yy] ]]; then
    DO_CRON=1
  else
    DO_CRON=0
  fi
}

confirm_plan() {
  if [[ $ASSUME_YES -eq 1 ]]; then
    return
  fi
  local seed_label="no" cron_label="no"
  [[ "$DO_SEED" -eq 1 ]] && seed_label="yes"
  [[ "$DO_CRON" -eq 1 ]] && cron_label="yes"

  printf '\n'
  printf 'Ready to deploy:\n'
  printf '  Repository:  %s\n' "$ROOT"
  printf '  URL:         https://%s\n' "$DOMAIN"
  printf '  Demo data:   %s\n' "$seed_label"
  printf '  Backup cron: %s\n' "$cron_label"
  printf '  Docker:      %s\n' "${DOCKER[*]}"
  printf '\n'
  local answer
  read -rp "Proceed? [Y/n]: " answer
  if [[ "$answer" =~ ^[Nn] ]]; then
    log "Cancelled. No changes were started."
    exit 0
  fi
}

# ---------------------------------------------------------------------------
# Deployment
# ---------------------------------------------------------------------------

dc() {
  "${DOCKER[@]}" compose "${COMPOSE_FILES[@]}" "$@"
}

start_stack() {
  log "Validating the merged Compose configuration..."
  dc config >/dev/null || die "The merged Compose configuration is invalid."

  log "Building and starting the stack. The first build can take 5-20 minutes..."
  if ! dc up -d --build; then
    warn "Compose failed. Recent state:"
    dc ps || true
    dc logs --tail=80 migrate api web caddy cloudflared || true
    die "Deployment failed before the stack was healthy."
  fi
  ok "Compose started."
}

wait_for_service() {
  local service="$1" tries="${2:-90}" i
  for ((i = 1; i <= tries; i++)); do
    if dc ps --status running --services 2>/dev/null | grep -qx "$service"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

wait_ready() {
  local service
  for service in api web caddy cloudflared; do
    wait_for_service "$service" 120 ||
      {
        warn "Service $service did not start. Recent state:"
        dc ps || true
        dc logs --tail=100 migrate postgres redis api web caddy cloudflared || true
        die "The stack did not become healthy."
      }
    ok "$service is running."
  done

  log "Checking PostgreSQL and Redis through the API..."
  local healthy=0 i
  for ((i = 1; i <= 60; i++)); do
    if dc exec -T api node -e \
      "fetch('http://127.0.0.1:4000/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" \
      >/dev/null 2>&1; then
      healthy=1
      break
    fi
    sleep 2
  done
  if [[ $healthy -ne 1 ]]; then
    warn "The API did not report ready. Recent logs:"
    dc logs --tail=100 migrate api postgres redis || true
    die "PostgreSQL or Redis is not ready."
  fi
  ok "API, PostgreSQL and Redis are ready."

  local logs=""
  for ((i = 1; i <= 30; i++)); do
    logs="$(dc logs --no-color cloudflared 2>/dev/null || true)"
    if [[ "$logs" == *"Registered tunnel connection"* ]]; then
      ok "cloudflared is connected to Cloudflare."
      return 0
    fi
    sleep 2
  done
  warn "cloudflared has not reported a registered connection yet."
  warn "Check the token and outbound access: cd \"$ROOT\" && ${DOCKER[*]} compose -f docker-compose.free.yml -f docker-compose.home.yml logs cloudflared"
}

seed_data() {
  [[ "$DO_SEED" -eq 1 ]] || {
    log "Demo data not loaded (use --seed to load it)."
    return
  }
  warn "Loading demo data. This resets the three demo organizations."
  if ! dc --profile tools run --rm seed; then
    warn "Seed failed. The stack is still running; retry with:"
    warn "  cd \"$ROOT\" && ${DOCKER[*]} compose -f docker-compose.free.yml -f docker-compose.home.yml --profile tools run --rm seed"
    return
  fi
  ok "Demo data loaded."
}

verify_public() {
  if [[ $SKIP_VERIFY -eq 1 ]]; then
    log "Skipping the public HTTPS check (--skip-verify)."
    return
  fi

  log "Waiting for https://$DOMAIN/health/ready ..."
  local i
  for ((i = 1; i <= 60; i++)); do
    if curl -fsS --max-time 10 "https://$DOMAIN/health/ready" >/dev/null 2>&1; then
      ok "Public health check passed: https://$DOMAIN/health/ready"
      return 0
    fi
    sleep 3
  done

  warn "The stack is running, but the public check did not pass yet."
  warn "Checklist:"
  warn "  1. The DNS record for $DOMAIN is proxied (orange cloud)."
  warn "  2. The tunnel public hostname is $DOMAIN -> HTTP -> http://caddy:80."
  warn "  3. cloudflared logs show a registered connection."
  warn "Retry: curl -sS https://$DOMAIN/health/ready"
  warn "Logs:  cd \"$ROOT\" && ${DOCKER[*]} compose -f docker-compose.free.yml -f docker-compose.home.yml logs cloudflared caddy"
}

install_cron() {
  [[ "$DO_CRON" -eq 1 ]] || return 0
  if ! have crontab; then
    warn "crontab is not installed; skipping the backup cron."
    return
  fi
  if ! docker info >/dev/null 2>&1; then
    warn "Docker needs sudo in this session; the cron job would fail. Log out/in and rerun with --cron."
    return
  fi

  local line current filtered
  line="15 3 * * * cd \"$ROOT\" && mkdir -p \"$ROOT/backups\" && ./infra/free/backup-home.sh >> \"$ROOT/backups/backup.log\" 2>&1"
  line="${line//%/\\%}"
  current="$(crontab -l 2>/dev/null || true)"
  filtered="$(printf '%s\n' "$current" | grep -Fv 'infra/free/backup-home.sh' || true)"
  {
    [[ -n "$filtered" ]] && printf '%s\n' "$filtered"
    printf '%s\n' "$line"
  } | crontab -
  ok "Installed daily backup cron at 03:15."
}

print_summary() {
  printf '\n'
  printf '%sDeployment complete.%s\n' "$C_GREEN" "$C_RESET"
  printf '  URL:      https://%s\n' "$DOMAIN"
  printf '  Health:   https://%s/health/ready\n' "$DOMAIN"
  printf '  Docs:     https://%s/docs\n' "$DOMAIN"
  printf '\n'
  if [[ "$DO_SEED" -eq 1 ]]; then
    printf 'Demo login:\n'
    printf '  Email:    demo@virtuaops.ai\n'
    printf '  Password: VirtuaOps!2026\n'
    printf '\n'
    warn "The demo password is public. Reset the seed or put Cloudflare Access in front of the site before sharing it widely."
  fi
  printf 'Useful commands:\n'
  printf '  cd "%s"\n' "$ROOT"
  printf '  %s compose -f docker-compose.free.yml -f docker-compose.home.yml logs -f\n' "${DOCKER[*]}"
  printf '  %s compose -f docker-compose.free.yml -f docker-compose.home.yml restart\n' "${DOCKER[*]}"
  printf '  ./infra/free/backup-home.sh\n'
  printf '\n'
  if [[ "${DOCKER[*]}" == *"sudo docker"* ]]; then
    printf 'Log out and back in so Docker works without sudo; the backup cron needs that.\n'
  fi
  printf 'No inbound router ports were opened. Do not forward 80 or 443.\n'
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

main() {
  log "VirtuaOps home-server deployment"
  check_os
  check_repo
  check_basic_commands
  ensure_docker
  ensure_compose
  check_compose_version

  if [[ $CHECK_ONLY -eq 0 ]]; then
    ensure_env_file
  fi

  resolve_domain
  resolve_token

  if [[ $CHECK_ONLY -eq 1 ]]; then
    ok "All checks passed. Nothing was changed."
    exit 0
  fi

  generate_and_write_env
  resolve_seed
  resolve_cron
  confirm_plan

  start_stack
  wait_ready
  seed_data
  verify_public
  install_cron
  print_summary
}

main "$@"
