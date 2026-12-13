#!/usr/bin/env bash
# Deploy the app on the omarchy host, from the host.
#
#   ssh organic@macbook-omarchy-intel \
#     'cd ~/dev/indivisiblefairoaks && git fetch origin main && git checkout main && git pull --ff-only && bash scripts/deploy-host.sh'
#
# The workstation is a trigger, never a build or env step. This script owns the
# whole path: it checks out `origin/main`, copies the host-owned env, installs
# the Quadlets, builds the image, pins its digest, restarts the units, checks
# health and the public pages, and rolls back the digest if health fails.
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
HEALTH_URL="http://127.0.0.1:3001/api/health"

die() {
  echo "deploy-host: $*" >&2
  exit 1
}

command -v podman >/dev/null || die "podman is not installed"
command -v git >/dev/null || die "git is not installed"
command -v curl >/dev/null || die "curl is not installed"
[ -d "$REPO/.git" ] || die "no checkout at $REPO"
[ -f "$ENV_FILE" ] || die "missing host env $ENV_FILE (the source of truth)"

cd "$REPO"

test -z "$(git status --porcelain)" || die "checkout is dirty; commit or remove changes first"

for key in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY CRON_SECRET; do
  grep -q "^${key}=." "$ENV_FILE" || die "$ENV_FILE has no value for $key"
done

git fetch origin main --prune
SHA=$(git rev-parse origin/main)

SITE_URL=$(sed -n 's/^NEXT_PUBLIC_SITE_URL=//p' "$ENV_FILE" | tail -1)
SITE_URL=${SITE_URL%\"}
SITE_URL=${SITE_URL#\"}
[ -n "$SITE_URL" ] || die "$ENV_FILE has no NEXT_PUBLIC_SITE_URL"
SITE_URL=${SITE_URL%/}
echo "deploy-host: $SHA -> $SITE_URL"

git checkout --detach "$SHA"

umask 077
install -m 600 "$ENV_FILE" "$REPO/.env.local"

mkdir -p "$QUADLET_DIR" "$(dirname "$DIGEST_FILE")"
install -m 644 \
  deploy/indivisible.network \
  deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  "$QUADLET_DIR/"

PREV_DIGEST=""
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
printf '[Container]\nImage=%s@%s\n' "$IMAGE" "$DIGEST" > "$DIGEST_FILE"
systemctl --user daemon-reload
systemctl --user restart indivisible-web.service
systemctl --user restart indivisible-cloudflared.service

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

if [ "$healthy" -ne 1 ]; then
  echo "deploy-host: health check failed for $SHA" >&2
  if [ -n "$PREV_DIGEST" ]; then
    printf '[Container]\nImage=%s@%s\n' "$IMAGE" "$PREV_DIGEST" > "$DIGEST_FILE"
    systemctl --user daemon-reload
    systemctl --user restart indivisible-web.service
    echo "deploy-host: rolled back to $PREV_DIGEST" >&2
  fi
  exit 1
fi

echo "deploy-host: health ok, commit $SHA"

for page in / /news /newsletters /admin/content; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$SITE_URL$page")
  case "$page:$code" in
    /:200 | /news:200 | /newsletters:200 | /admin/content:200 | /admin/content:302 | /admin/content:307) ;;
    *)
      echo "deploy-host: $page answered $code" >&2
      exit 1
      ;;
  esac
  echo "deploy-host: $page $code"
done

echo "DEPLOY OK $SHA"
