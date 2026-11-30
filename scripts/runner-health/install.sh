#!/usr/bin/env bash
# Install the private runner-health exporter on one ghrunner-pool host.
#
# Run as the runner user; this deliberately uses only rootless Podman and
# systemd --user. It binds loopback and the host's private Tailscale IPv4, never
# a public interface, and never needs sudo.
set -euo pipefail

HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STATE_DIR="${HOME}/.local/share/ghrunner-health"
BIN_DIR="${HOME}/.local/bin"
UNIT_DIR="${HOME}/.config/systemd/user"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=${XDG_RUNTIME_DIR}/bus}"

for command in podman systemctl curl python3 tailscale; do
  command -v "${command}" >/dev/null 2>&1 || {
    echo "missing required command: ${command}" >&2
    exit 1
  }
done

podman image exists localhost/ghrunner-pool:latest || {
  echo "missing localhost/ghrunner-pool:latest; deploy the pool image first" >&2
  exit 1
}
podman network inspect ghrunner-pool >/dev/null 2>&1 || {
  echo "missing rootless ghrunner-pool network; start the pool network holder first" >&2
  exit 1
}

install -d -m 0755 "${STATE_DIR}" "${BIN_DIR}" "${UNIT_DIR}"
install -m 0644 "${HERE}/exporter.py" "${STATE_DIR}/exporter.py"
install -m 0755 "${HERE}/start-exporter.sh" "${BIN_DIR}/ghrunner-health-exporter"
install -m 0755 "${HERE}/publish.sh" "${BIN_DIR}/ghrunner-health-publish"
install -m 0644 "${HERE}/runner-health-exporter.service" "${UNIT_DIR}/runner-health-exporter.service"
install -m 0644 "${HERE}/runner-health-publish.service" "${UNIT_DIR}/runner-health-publish.service"
install -m 0644 "${HERE}/runner-health-publish.timer" "${UNIT_DIR}/runner-health-publish.timer"

systemctl --user daemon-reload
"${BIN_DIR}/ghrunner-health-publish"
systemctl --user enable runner-health-publish.timer
systemctl --user restart runner-health-publish.timer
systemctl --user enable runner-health-exporter.service
systemctl --user restart runner-health-exporter.service

healthy=false
for _ in $(seq 1 30); do
  response="$(curl -sS --max-time 3 http://127.0.0.1:9100 2>/dev/null || true)"
  if [[ "${response}" == *'"healthy": true'* || "${response}" == *'"healthy":true'* ]]; then
    echo "runner-health exporter is healthy on 127.0.0.1:9100 and the private tailnet"
    echo "${response}"
    healthy=true
    break
  fi
  sleep 1
done

if [[ "${healthy}" != true ]]; then
  echo "runner-health exporter did not become healthy" >&2
  systemctl --user --no-pager --lines=20 status runner-health-exporter.service || true
  journalctl --user -u runner-health-exporter.service -n 30 --no-pager || true
  exit 1
fi
