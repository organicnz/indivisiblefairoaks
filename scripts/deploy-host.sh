#!/usr/bin/env bash
# Deploy the app on the omarchy host, from the host.
#
#   ssh organic@macbook-omarchy-intel \
#     'cd ~/dev/indivisiblefairoaks && git fetch origin main && git checkout main && git pull --ff-only && bash scripts/deploy-host.sh'
#
# The workstation is a trigger, never a build or env step. This script owns the
# whole path: it checks out `origin/main`, copies the host-owned env, installs
# the Quadlets, builds the image, pins its digest, restarts the units, checks
# health and the public pages, and restores both the previous digest and the
# previous env if anything after the switch fails.
#
# The env source of truth is `~/.config/indivisible/app.env` (mode 600), outside
# the checkout so a checkout never clobbers it. The checkout's `.env.local` is a
# copy at mode 600, used by the build secret and the runtime EnvironmentFile.
set -euo pipefail

REPO="${REPO:-$HOME/dev/indivisiblefairoaks}"
ENV_FILE="${ENV_FILE:-$HOME/.config/indivisible/app.env}"
QUADLET_DIR="${QUADLET_DIR:-$HOME/.config/containers/systemd}"
IMAGE="localhost/indivisible-web"
DIGEST_FILE="$QUADLET_DIR/indivisible-web.container.d/50-image.conf"
LOCK_FILE="$HOME/.config/indivisible/deploy.lock"
HEALTH_URL="http://127.0.0.1:3001/api/health"

TMP_ENV=""
TMP_CONF=""
PREV_ENV=""
PREV_CONF=""
PREV_DIGEST=""
SWITCHED=0
DONE=0

die() {
  echo "deploy-host: $*" >&2
  exit 1
}

cleanup() {
  rm -f "${TMP_ENV:-}" "${TMP_CONF:-}" "${PREV_ENV:-}" "${PREV_CONF:-}" \
    "$REPO/.env.local.tmp" "$DIGEST_FILE.tmp"
}

rollback() {
  [ "$SWITCHED" -eq 1 ] || return 0
  [ "$DONE" -eq 1 ] && return 0
  echo "deploy-host: rolling back" >&2
  if [ -n "$PREV_CONF" ] && [ -f "$PREV_CONF" ]; then
    cp -p "$PREV_CONF" "$DIGEST_FILE"
  elif [ -n "$PREV_DIGEST" ]; then
    printf '[Container]\nImage=%s@%s\n' "$IMAGE" "$PREV_DIGEST" > "$DIGEST_FILE"
  else
    rm -f "$DIGEST_FILE"
  fi
  if [ -n "$PREV_ENV" ] && [ -f "$PREV_ENV" ]; then
    cp -p "$PREV_ENV" "$REPO/.env.local"
  fi
  systemctl --user daemon-reload || true
  systemctl --user restart indivisible-web.service || true
  systemctl --user restart indivisible-cloudflared.service || true
}

on_exit() {
  local rc=$?
  trap - EXIT
  if [ "$rc" -ne 0 ]; then
    rollback
  fi
  cleanup
  exit "$rc"
}
trap on_exit EXIT

command -v podman >/dev/null || die "podman is not installed"
command -v git >/dev/null || die "git is not installed"
command -v curl >/dev/null || die "curl is not installed"
command -v flock >/dev/null || die "flock is not installed"
[ -d "$REPO/.git" ] || die "no checkout at $REPO"
[ -f "$ENV_FILE" ] || die "missing host env $ENV_FILE (the source of truth)"

mkdir -p "$(dirname "$LOCK_FILE")"
exec 9>"$LOCK_FILE"
flock -n 9 || die "another deploy holds $LOCK_FILE"

cd "$REPO"
test -z "$(git status --porcelain)" || die "checkout is dirty; commit or remove changes first"

MODE=$(stat -c %a "$ENV_FILE")
[ "$MODE" = "600" ] || die "$ENV_FILE is mode $MODE; run: chmod 600 $ENV_FILE"

if grep -Evq '^[[:space:]]*(#.*)?$|^[A-Z_][A-Z0-9_]*=' "$ENV_FILE"; then
  die "$ENV_FILE has a line that is not a comment or NAME=value"
fi

for forbidden in NEXT_E2E_BUILD CONTACT_SUBMISSION_TEST_MODE CONTACT_FUNCTION_URL NEXT_SKIP_ENV_VALIDATION; do
  if grep -q "^${forbidden}=" "$ENV_FILE"; then
    die "$ENV_FILE contains $forbidden, which is a CI-only switch"
  fi
done

for key in NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY CRON_SECRET; do
  grep -q "^${key}=." "$ENV_FILE" || die "$ENV_FILE has no value for $key"
done

SITE_URL=$(sed -n 's/^NEXT_PUBLIC_SITE_URL=//p' "$ENV_FILE" | tail -1)
SITE_URL=${SITE_URL%\"}
SITE_URL=${SITE_URL#\"}
case "$SITE_URL" in
  https://*) ;;
  *) die "$ENV_FILE has NEXT_PUBLIC_SITE_URL=$SITE_URL; it must be an https origin" ;;
esac
SITE_URL=${SITE_URL%/}

git fetch origin main --prune
SHA=$(git rev-parse origin/main)
echo "deploy-host: $SHA -> $SITE_URL"

git checkout --detach "$SHA"

if [ -f "$REPO/.env.local" ]; then
  PREV_ENV=$(mktemp)
  cp -p "$REPO/.env.local" "$PREV_ENV"
fi

TMP_ENV="$REPO/.env.local.tmp"
install -m 600 "$ENV_FILE" "$TMP_ENV"
mv "$TMP_ENV" "$REPO/.env.local"
TMP_ENV=""

mkdir -p "$QUADLET_DIR" "$(dirname "$DIGEST_FILE")"
install -m 644 \
  deploy/indivisible.network \
  deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  "$QUADLET_DIR/"

if [ -f "$DIGEST_FILE" ]; then
  PREV_CONF=$(mktemp)
  cp -p "$DIGEST_FILE" "$PREV_CONF"
fi
if podman container exists indivisible-web; then
  PREV_IMAGE=$(podman inspect indivisible-web --format '{{.Image}}')
  podman tag "$PREV_IMAGE" "$IMAGE:rollback"
  PREV_DIGEST=$(podman image inspect "$PREV_IMAGE" --format '{{.Digest}}' 2>/dev/null || true)
fi

podman build \
  --secret id=env,src=.env.local \
  --build-arg GITHUB_SHA="$SHA" \
  -t "$IMAGE:$SHA" \
  -t "$IMAGE:latest" \
  -f Containerfile .

DIGEST=$(podman image inspect "$IMAGE:$SHA" --format '{{.Digest}}')
TMP_CONF="$DIGEST_FILE.tmp"
printf '[Container]\nImage=%s@%s\n' "$IMAGE" "$DIGEST" > "$TMP_CONF"
mv "$TMP_CONF" "$DIGEST_FILE"
TMP_CONF=""
SWITCHED=1

systemctl --user daemon-reload || die "daemon-reload failed"
systemctl --user restart indivisible-web.service || die "web restart failed"
systemctl --user restart indivisible-cloudflared.service || die "tunnel restart failed"

healthy=0
for _ in $(seq 1 30); do
  if body=$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null) &&
    printf '%s' "$body" | grep -q '"status":"ok"' &&
    printf '%s' "$body" | grep -q "\"commit\":\"$SHA\""; then
    healthy=1
    break
  fi
  sleep 2
done
[ "$healthy" -eq 1 ] || die "health check failed for $SHA"

echo "deploy-host: health ok, commit $SHA"

CHECK_CODE=000
check_page() {
  local page=$1
  local allowed
  case "$page" in
    /admin/content) allowed="200 302 307" ;;
    *) allowed="200" ;;
  esac
  for _ in $(seq 1 15); do
    CHECK_CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$SITE_URL$page" || true)
    case " $allowed " in
      *" $CHECK_CODE "*) return 0 ;;
    esac
    sleep 2
  done
  return 1
}

for page in / /news /newsletters /admin/content; do
  check_page "$page" || die "$page answered $CHECK_CODE"
  echo "deploy-host: $page $CHECK_CODE"
done

DONE=1
echo "DEPLOY OK $SHA"
