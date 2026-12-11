#!/bin/sh
# All-in-one entrypoint for the Render free-tier deployment.
#
# Render's free plan has no background-worker service type, so this single
# container runs migrations, the API, the BullMQ worker, the web server and
# Caddy (the public edge on $PORT). If any process exits, the container exits
# so the platform restarts the whole unit instead of serving a half-dead app.
set -eu

cd /app

echo "[virtuaops-render] applying database migrations..."
pnpm --filter @virtuaops/database db:deploy

echo "[virtuaops-render] starting api, worker, web and caddy..."
pnpm --filter @virtuaops/api start &
API_PID=$!
pnpm --filter @virtuaops/worker start &
WORKER_PID=$!
pnpm --filter @virtuaops/web start &
WEB_PID=$!
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
CADDY_PID=$!

shutdown() {
  echo "[virtuaops-render] shutting down..."
  kill "$API_PID" "$WORKER_PID" "$WEB_PID" "$CADDY_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  exit 0
}
trap shutdown INT TERM

failed=0
while true; do
  for pid in "$API_PID" "$WORKER_PID" "$WEB_PID" "$CADDY_PID"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "[virtuaops-render] process $pid exited unexpectedly" >&2
      failed=1
      break 2
    fi
  done
  sleep 2
done

kill "$API_PID" "$WORKER_PID" "$WEB_PID" "$CADDY_PID" 2>/dev/null || true
wait "$API_PID" "$WORKER_PID" "$WEB_PID" "$CADDY_PID" 2>/dev/null || true
exit "$failed"
