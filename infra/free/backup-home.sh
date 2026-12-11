#!/usr/bin/env bash
#
# Back up the home-server deployment: PostgreSQL plus the uploads volume.
#
#   ./infra/free/backup-home.sh
#
# Writes gzipped dumps to ./backups/. Copy that directory off the machine.
# This script is for the Cloudflare Tunnel overlay; it is not used by the
# Oracle/VM deployment.

set -euo pipefail

# cron runs with a minimal PATH; make sure Docker is findable.
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
if ! command -v docker >/dev/null 2>&1; then
  echo "docker was not found in PATH" >&2
  exit 1
fi

ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"

COMPOSE=(docker compose -f docker-compose.free.yml -f docker-compose.home.yml)
STAMP="$(date +%F-%H%M%S)"
DEST="$ROOT/backups"

mkdir -p "$DEST"

echo "Backing up PostgreSQL..."
# shellcheck disable=SC2016 # expanded inside the postgres container
"${COMPOSE[@]}" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' \
  | gzip > "$DEST/db-$STAMP.sql.gz"

echo "Backing up uploads..."
docker run --rm \
  -v virtuaops-free_uploads:/data:ro \
  -v "$DEST:/backup" \
  alpine tar czf "/backup/uploads-$STAMP.tgz" -C /data .

echo
echo "Wrote:"
echo "  $DEST/db-$STAMP.sql.gz"
echo "  $DEST/uploads-$STAMP.tgz"
echo
echo "Copy these files off this machine."
