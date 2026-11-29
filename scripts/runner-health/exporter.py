#!/usr/bin/env python3
"""Private runner health exporter.

The host-side publisher writes a fresh status file after running
`fleet-pool --host-health`. This server exposes that status only inside the
rootless `ghrunner-pool` network (and on the host loopback publish). It is not
a generic host port: the container has no host networking, and the CI job
reaches it at http://ghrunner-health:9100 from that network.

A missing, malformed, stale, or unhealthy status is a 503. Only a fresh
`fleet-pool --host-health` success is a 200.
"""

from __future__ import annotations

import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

STATUS_PATH = Path(os.environ.get("RUNNER_HEALTH_STATUS_PATH", "/health/status.json"))
MAX_AGE_SECONDS = int(os.environ.get("RUNNER_HEALTH_MAX_AGE_SECONDS", "180"))
BIND = os.environ.get("RUNNER_HEALTH_BIND", "0.0.0.0")
PORT = int(os.environ.get("RUNNER_HEALTH_PORT", "9100"))


def load_status() -> tuple[int, dict]:
    now = time.time()
    try:
        data = json.loads(STATUS_PATH.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return 503, {
            "schema": 1,
            "healthy": False,
            "error": "health status file is missing",
        }
    except (OSError, ValueError) as exc:
        return 503, {
            "schema": 1,
            "healthy": False,
            "error": f"health status is unreadable: {exc}",
        }

    if not isinstance(data, dict):
        return 503, {
            "schema": 1,
            "healthy": False,
            "error": "health status is not a JSON object",
        }

    checked_at = data.get("checked_at_epoch")
    try:
        age = max(0.0, now - float(checked_at))
    except (TypeError, ValueError):
        age = None

    data["age_seconds"] = round(age, 1) if age is not None else None

    if age is None:
        data["healthy"] = False
        data["error"] = "health status has no valid checked_at_epoch"
    elif age > MAX_AGE_SECONDS:
        data["healthy"] = False
        data["error"] = (
            f"health status is stale ({age:.0f}s old; max {MAX_AGE_SECONDS}s)"
        )
    elif data.get("healthy") is not True:
        data.setdefault("error", "host health check did not pass")
    elif not isinstance(data.get("slot"), str) or not data["slot"]:
        data["healthy"] = False
        data["error"] = "health status has no slot"

    return (200 if data.get("healthy") is True else 503), data


class Handler(BaseHTTPRequestHandler):
    server_version = "ghrunner-health/1"
    sys_version = ""

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        if self.path not in ("/", "/health", "/healthz"):
            self.send_error(404)
            return

        status, payload = load_status()
        body = (json.dumps(payload, sort_keys=True) + "\n").encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

    def log_message(self, fmt: str, *args: object) -> None:
        # One request per scheduled probe is enough; do not turn the journal into
        # an access log. Server errors still reach systemd through stderr.
        return


def main() -> int:
    server = ThreadingHTTPServer((BIND, PORT), Handler)
    server.daemon_threads = True
    print(
        f"runner-health exporter listening on {BIND}:{PORT}, "
        f"status={STATUS_PATH}, max_age={MAX_AGE_SECONDS}s",
        file=sys.stderr,
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        return 0
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
