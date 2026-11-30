#!/usr/bin/env bash
# Start the private runner-health exporter.
#
# The listener is deliberately dual: loopback for local operations and the
# host's private Tailscale IPv4 for the discovery job's remote probe. It never
# binds 0.0.0.0 and never opens a public port.
set -euo pipefail

TAILSCALE_IP="$(/usr/bin/tailscale ip -4 2>/dev/null | head -n1)"
if [[ -z "${TAILSCALE_IP}" ]]; then
  echo "tailscale IPv4 is unavailable" >&2
  exit 1
fi

exec /usr/bin/podman run --rm --name ghrunner-health \
  --network ghrunner-pool \
  --publish 127.0.0.1:9100:9100 \
  --publish "${TAILSCALE_IP}:9100:9100" \
  --volume "${HOME}/.local/share/ghrunner-health:/health:ro" \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=8m \
  --cap-drop=all \
  --security-opt=no-new-privileges \
  --pids-limit=32 \
  --memory=32m \
  --memory-swap=64m \
  --env PYTHONDONTWRITEBYTECODE=1 \
  --label io.ghrunner.health-exporter=1 \
  --entrypoint /usr/bin/python3 \
  localhost/ghrunner-pool:latest /health/exporter.py
