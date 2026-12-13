#!/bin/sh
# Start MinoBotto with automatic crash recovery.
# Exits cleanly on exit 0 (world closed) or SIGTERM/SIGINT (stopped by Fabric Mod).
set -eu

HOME_DIR="$HOME/.hermes/profiles/minobotto"
export HERMES_HOME="$HOME_DIR"
NODE="${HERMES_NODE:-$HOME/.hermes/tools/node-26.12.1-linux-x64/bin/node}"
if [ -z "${HERMES_NODE:-}" ] && [ ! -x "$NODE" ]; then NODE=node; fi
command -v "$NODE" >/dev/null || { printf 'Node fehlt: HERMES_NODE setzen.\n' >&2; exit 1; }

# Forward SIGTERM/SIGINT directly to child and exit cleanly
CHILD_PID=""
stop_bot() {
  if [ -n "$CHILD_PID" ]; then
    kill -TERM "$CHILD_PID" 2>/dev/null || true
    wait "$CHILD_PID" 2>/dev/null || true
  fi
  exit 0
}
trap stop_bot INT TERM

# If --once is passed, run once without supervising
for a in "$@"; do
  if [ "$a" = "--once" ]; then
    exec "$NODE" "$HOME_DIR/scripts/reflex.mjs" "$@"
  fi
done

RETRIES=0
MAX_RETRIES=6
while true; do
  START_TS=$(date +%s)
  set +e
  "$NODE" "$HOME_DIR/scripts/reflex.mjs" "$@" &
  CHILD_PID=$!
  wait "$CHILD_PID"
  RC=$?
  CHILD_PID=""
  set -e

  # Exit 0 (normal server close) or Exit 2 (explicit kick) -> do not restart
  if [ "$RC" -eq 0 ] || [ "$RC" -eq 2 ]; then
    exit "$RC"
  fi

  NOW_TS=$(date +%s)
  UPTIME=$((NOW_TS - START_TS))
  # Reset retry counter if bot stayed alive at least 60s
  if [ "$UPTIME" -ge 60 ]; then
    RETRIES=0
  fi

  RETRIES=$((RETRIES + 1))
  if [ "$RETRIES" -gt "$MAX_RETRIES" ]; then
    echo "play.sh: reflex crashed $MAX_RETRIES times rapidly (last exit $RC), giving up." >&2
    exit "$RC"
  fi

  echo "play.sh: reflex exited unexpectedly (code $RC, uptime ${UPTIME}s) — restarting in 3s (attempt $RETRIES/$MAX_RETRIES)..." >&2
  sleep 3
done
