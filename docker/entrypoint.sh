#!/bin/bash
set -euo pipefail

# Starts the Flask backend (gunicorn) and the Next.js frontend in one container.
# The backend always binds to the container loopback; only the frontend is exposed.

BACKEND_PORT="${DASHBOARD_BACKEND_PORT:-10323}"
FRONTEND_PORT="${DASHBOARD_FRONTEND_PORT:-4000}"
FRONTEND_HOST="${DASHBOARD_FRONTEND_HOST:-0.0.0.0}"

export BACKEND_API_BASE="${BACKEND_API_BASE:-http://127.0.0.1:${BACKEND_PORT}}"

cd /app/backend
./venv/bin/gunicorn \
  --workers "${GUNICORN_WORKERS:-2}" \
  --bind "127.0.0.1:${BACKEND_PORT}" \
  --access-logfile - \
  --error-logfile - \
  "tmux_dashboard:create_app()" &
backend_pid=$!

cd /app/frontend
./node_modules/.bin/next start -H "$FRONTEND_HOST" -p "$FRONTEND_PORT" &
frontend_pid=$!

trap 'kill "$backend_pid" "$frontend_pid" 2>/dev/null || true' TERM INT

# Exit as soon as either process stops so the container restart policy applies.
wait -n "$backend_pid" "$frontend_pid" || true
kill "$backend_pid" "$frontend_pid" 2>/dev/null || true
wait || true
exit 1
