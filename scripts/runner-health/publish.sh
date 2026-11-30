#!/usr/bin/env bash
# Publish this host's real fleet health for the private exporter.
#
# Run from a systemd user timer. The status file is consumed by the
# ghrunner-health sidecar; it contains no credentials or pool.env contents.
set -u

STATE_DIR="${HOME}/.local/share/ghrunner-health"
STATUS_FILE="${STATE_DIR}/status.json"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=${XDG_RUNTIME_DIR}/bus}"

mkdir -p "${STATE_DIR}"
chmod 0755 "${STATE_DIR}"

POOL_ENV="${GH_RUNNER_POOL_ENV:-${HOME}/.config/ghrunner/pool.env}"
if [[ -r "${POOL_ENV}" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "${POOL_ENV}"
  set +a
fi

FLEET_POOL="${HOME}/.local/bin/fleet-pool"
RC=0
OUTPUT=""
if [[ -x "${FLEET_POOL}" ]]; then
  OUTPUT="$(timeout 45 "${FLEET_POOL}" --host-health 2>&1)" || RC=$?
else
  RC=127
  OUTPUT="fleet-pool is not installed at ${FLEET_POOL}"
fi

SLOT="$(printf '%s\n' "${OUTPUT}" | sed -n 's/.*slot=\([^ ]*\).*/\1/p' | tail -n 1)"
if [[ -z "${SLOT}" ]]; then
  SLOT="$(hostname)"
fi

# The pool service holds a runner-management credential in pool.env. Publish
# its live view of this repository's registered pool runners so CI does not
# need a second admin PAT (the default GITHUB_TOKEN cannot list runners).
REPO="${RUNNER_HEALTH_REPO:-organicnz/indivisiblefairoaks}"
REGISTRY_RC=0
REGISTRY_JSON=""
if command -v gh >/dev/null 2>&1; then
  REGISTRY_JSON="$(timeout 30 gh api "repos/${REPO}/actions/runners" \
    --jq '[.runners[] | {name, status, busy, labels: [.labels[].name]}]' 2>&1)" || REGISTRY_RC=$?
else
  REGISTRY_RC=127
  REGISTRY_JSON="gh is not installed"
fi

STATE_DIR="${STATE_DIR}" STATUS_FILE="${STATUS_FILE}" RC="${RC}" SLOT="${SLOT}" \
  OUTPUT="${OUTPUT}" REPO="${REPO}" REGISTRY_RC="${REGISTRY_RC}" \
  REGISTRY_JSON="${REGISTRY_JSON}" EXPECTED_SLOTS="${POOL_EXPECTED_SLOTS:-}" \
  python3 - <<'PY'
import json
import os
import tempfile
import time
from datetime import datetime, timezone

state_dir = os.environ["STATE_DIR"]
status_file = os.environ["STATUS_FILE"]
rc = int(os.environ["RC"])
slot = os.environ["SLOT"]
output = os.environ.get("OUTPUT", "")
now = time.time()
repo = os.environ["REPO"]
registry_rc = int(os.environ["REGISTRY_RC"])
registry_raw = os.environ.get("REGISTRY_JSON", "")
registry_error = None
pool_runners = []
expected_slots = [
    slot for slot in os.environ.get("EXPECTED_SLOTS", "").split() if slot
]

if registry_rc != 0:
    registry_error = (
        f"gh api {repo}/actions/runners exited {registry_rc}: "
        f"{registry_raw.strip()[:500]}"
    )
else:
    try:
        registered = json.loads(registry_raw)
        if not isinstance(registered, list):
            raise ValueError("runner list is not an array")
    except (TypeError, ValueError) as exc:
        registry_error = f"registered runner list is invalid: {exc}"
    else:
        for runner in registered:
            if not isinstance(runner, dict):
                continue
            labels = [str(label) for label in runner.get("labels", [])]
            pool_labels = [label for label in labels if label.startswith("pool-")]
            if not pool_labels:
                continue
            pool_runners.append(
                {
                    "name": str(runner.get("name", "")),
                    "status": str(runner.get("status", "unknown")),
                    "busy": runner.get("busy") is True,
                    "pool_labels": pool_labels,
                }
            )

registry_error_text = ""
if registry_error:
    registry_error_text = registry_error

healthy = rc == 0 and registry_error is None
payload = {
    "schema": 3,
    "slot": slot,
    "healthy": healthy,
    "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    "checked_at_epoch": now,
    "source": "fleet-pool --host-health + gh api actions/runners",
    "host_health": output.strip(),
    "registry": {
        "repo": repo,
        "checked_at_epoch": now,
        "error": registry_error_text or None,
        "pool_runners": pool_runners,
        "expected_slots": expected_slots,
    },
}
if rc != 0:
    payload["error"] = f"fleet-pool --host-health exited {rc}"
if registry_error:
    payload["error"] = (
        f"{payload.get('error', '')}; {registry_error}".strip("; ")
    )

fd, tmp = tempfile.mkstemp(prefix=".status.", dir=state_dir, text=True)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, sort_keys=True)
        handle.write("\n")
    os.chmod(tmp, 0o644)
    os.replace(tmp, status_file)
finally:
    if os.path.exists(tmp):
        os.unlink(tmp)
PY
