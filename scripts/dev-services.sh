#!/usr/bin/env bash
# Local PostgreSQL + Redis for Nix-enabled machines without Docker.
# Uses nix to resolve binaries from the locked nixpkgs cache.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA="$ROOT/.data"
NIX_FLAGS=(--extra-experimental-features "nix-command flakes")
PG_EXPR='let f = builtins.getFlake "nixpkgs"; pkgs = f.legacyPackages.${builtins.currentSystem}; in pkgs.postgresql_17.withPackages (ps: [ ps.pgvector ])'

require_nix() {
  if ! command -v nix >/dev/null 2>&1; then
    echo "nix is required for this script. Use Docker Compose instead: docker compose up -d postgres redis"
    exit 1
  fi
}

resolve_paths() {
  mkdir -p "$DATA"
  if [ ! -f "$DATA/pg-path" ] || [ ! -x "$(cat "$DATA/pg-path" 2>/dev/null)/bin/pg_ctl" ]; then
    nix "${NIX_FLAGS[@]}" build --no-link --print-out-paths --impure --expr "$PG_EXPR" > "$DATA/pg-path"
  fi
  if [ ! -f "$DATA/redis-path" ] || [ ! -x "$(cat "$DATA/redis-path" 2>/dev/null)/bin/redis-server" ]; then
    nix "${NIX_FLAGS[@]}" build --no-link --print-out-paths nixpkgs#redis > "$DATA/redis-path"
  fi
  PG_BIN="$(cat "$DATA/pg-path")/bin"
  REDIS_BIN="$(cat "$DATA/redis-path")/bin"
}

init_postgres() {
  mkdir -p "$DATA/postgres" "$DATA/redis" "$DATA/uploads"
  if [ ! -f "$DATA/postgres/PG_VERSION" ]; then
    "$PG_BIN/initdb" -D "$DATA/postgres" -U virtuaops --auth=trust --no-locale --encoding=UTF8 > "$DATA/initdb.log"
  fi
}

start() {
  require_nix
  resolve_paths
  init_postgres
  if "$PG_BIN/pg_ctl" -D "$DATA/postgres" status >/dev/null 2>&1; then
    echo "PostgreSQL already running"
  else
    "$PG_BIN/pg_ctl" -D "$DATA/postgres" -l "$DATA/postgres.log" \
      -o "-p 5432 -k $DATA/postgres" start
  fi
  "$PG_BIN/createdb" -h localhost -p 5432 -U virtuaops virtuaops 2>/dev/null || true
  "$PG_BIN/psql" -h localhost -p 5432 -U virtuaops -d virtuaops \
    -c 'CREATE EXTENSION IF NOT EXISTS vector;' >/dev/null
  if "$REDIS_BIN/redis-cli" ping >/dev/null 2>&1; then
    echo "Redis already running"
  else
    "$REDIS_BIN/redis-server" --daemonize yes --dir "$DATA/redis" --port 6379 \
      --save '' --appendonly no --logfile "$DATA/redis.log"
  fi
  echo "PostgreSQL: localhost:5432  Redis: localhost:6379"
}

stop() {
  resolve_paths
  if "$PG_BIN/pg_ctl" -D "$DATA/postgres" status >/dev/null 2>&1; then
    "$PG_BIN/pg_ctl" -D "$DATA/postgres" stop -m fast
  fi
  if "$REDIS_BIN/redis-cli" ping >/dev/null 2>&1; then
    "$REDIS_BIN/redis-cli" shutdown nosave || true
  fi
  echo "Local services stopped"
}

status() {
  resolve_paths
  "$PG_BIN/pg_ctl" -D "$DATA/postgres" status || true
  "$REDIS_BIN/redis-cli" ping || true
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "Usage: $0 {start|stop|status}"; exit 1 ;;
esac
