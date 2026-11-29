#!/usr/bin/env bash
# =============================================================================
# Runner health check — run from your Mac
# =============================================================================
# The exporter is private by design:
#   * inside a pool host:  http://ghrunner-health:9100 on the ghrunner-pool network
#   * from ops:            ssh <host> curl http://127.0.0.1:9100
# The tailnet 100.x:9100 path is deliberately not opened. This script uses the
# same private loopback path ops actually has: SSH.
#
# Usage: bash scripts/check-runners.sh
# Exits non-zero if any host cannot produce a fresh, healthy 200.
# =============================================================================
set -euo pipefail

HEALTH_PORT=9100
POOL_HOSTS=(backend ghrunner-1 ghrunner-2 ghrunner-3)
PROBE_FAILED=0

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "  GitHub Actions Runner Health Check"
echo "═══════════════════════════════════════════════════════════════"
echo ""

# ── GitHub API — registered runners ──────────────────────────────────────────
echo "▸ Registered runners (GitHub API):"
TOTAL=$(gh api repos/organicnz/indivisiblefairoaks/actions/runners \
  --jq '.total_count' 2>/dev/null || true)
if [[ -z "$TOTAL" ]]; then
  echo "  (GitHub API error)"
elif [[ "$TOTAL" == "0" ]]; then
  echo "  0 registered — expected while every ephemeral pool slot is idle."
  echo "  A queued self-hosted job starts a runner on demand; check the pool host timers if it stays 0 under load."
else
  gh api repos/organicnz/indivisiblefairoaks/actions/runners \
    --jq '.runners[] | "  \(.name)  status=\(.status)  labels=[\(.labels | map(.name) | join(","))]"' \
    2>/dev/null || echo "  (runner list unavailable)"
fi
echo ""

# ── Private exporter probes ──────────────────────────────────────────────────
echo "▸ Private exporter probes (SSH → host loopback):"
for host in "${POOL_HOSTS[@]}"; do
  echo "▸ ${host}:"
  RC=0
  RESPONSE=$(ssh -o BatchMode=yes -o ConnectTimeout=5 "$host" \
    "curl -sS --max-time 5 -w '\nHTTP_STATUS=%{http_code}' http://127.0.0.1:${HEALTH_PORT}" \
    2>&1) || RC=$?
  BODY=$(printf '%s\n' "$RESPONSE" | sed '$d')
  STATUS=$(printf '%s\n' "$RESPONSE" | sed -n '$s/^HTTP_STATUS=//p')
  echo "  probe: ssh ${host} → http://127.0.0.1:${HEALTH_PORT}"
  echo "  http:  ${STATUS:-none}  (ssh/curl exit ${RC})"
  echo "  body:  ${BODY:-<empty>}"
  if [[ "$RC" -ne 0 || "$STATUS" != "200" ]]; then
    PROBE_FAILED=1
  fi
  echo ""
done
if [[ "$PROBE_FAILED" -eq 0 ]]; then
  echo "✅ Every pool host exporter returned a fresh HTTP 200."
else
  echo "❌ At least one pool host exporter is unreachable or unhealthy."
fi
echo ""

# ── Recent CI runs ───────────────────────────────────────────────────────────
echo "▸ Recent CI runs:"
gh run list --repo organicnz/indivisiblefairoaks --limit 5 \
  --json status,conclusion,name,createdAt,headBranch \
  --jq '.[] | "  [\(.status)/\(.conclusion // "pending")] \(.name) @ \(.headBranch) \(.createdAt)"' \
  2>/dev/null || echo "  (gh CLI error)"
echo ""

exit "$PROBE_FAILED"
