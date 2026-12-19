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
DATA_ENV="${DATA_ENV:-$HOME/.config/indivisible/data.env}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/.config/indivisible/backups}"
QUADLET_DIR="${QUADLET_DIR:-$HOME/.config/containers/systemd}"
IMAGE="localhost/indivisible-web"
DIGEST_FILE="$QUADLET_DIR/indivisible-web.container.d/50-image.conf"
KEY_FILE="$HOME/.config/indivisible/pgsodium_root.key"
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
    "$REPO/.env.local.tmp" "$DIGEST_FILE.tmp" "$KEY_FILE.tmp"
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
[ -f "$DATA_ENV" ] || die "missing local data-plane env $DATA_ENV"
[ -f "$BACKUP_DIR/supabase-hosted.pgcustom" ] ||
  die "missing hosted dump $BACKUP_DIR/supabase-hosted.pgcustom (the revert artifact)"

mkdir -p "$(dirname "$LOCK_FILE")"
exec 9>"$LOCK_FILE"
flock -n 9 || die "another deploy holds $LOCK_FILE"

cd "$REPO"
test -z "$(git status --porcelain)" || die "checkout is dirty; commit or remove changes first"

MODE=$(stat -c %a "$ENV_FILE")
[ "$MODE" = "600" ] || die "$ENV_FILE is mode $MODE; run: chmod 600 $ENV_FILE"
MODE=$(stat -c %a "$DATA_ENV")
[ "$MODE" = "600" ] || die "$DATA_ENV is mode $MODE; run: chmod 600 $DATA_ENV"

if grep -Evq '^[[:space:]]*(#.*)?$|^[A-Z_][A-Z0-9_]*=' "$ENV_FILE"; then
  die "$ENV_FILE has a line that is not a comment or NAME=value"
fi

for forbidden in NEXT_E2E_BUILD CONTACT_SUBMISSION_TEST_MODE CONTACT_FUNCTION_URL NEXT_SKIP_ENV_VALIDATION; do
  if grep -q "^${forbidden}=" "$ENV_FILE"; then
    die "$ENV_FILE contains $forbidden, which is a CI-only switch"
  fi
done

for key in NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY SUPABASE_INTERNAL_URL CRON_SECRET; do
  grep -q "^${key}=." "$ENV_FILE" || die "$ENV_FILE has no value for $key"
done

if sed -n 's/^NEXT_PUBLIC_SUPABASE_URL=//p' "$ENV_FILE" | tail -1 | grep -q 'supabase\.co'; then
  die "$ENV_FILE still points at hosted Supabase; the browser URL must be the site's /api/supabase proxy"
fi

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

# pgsodium's root key is not in the data volume. It must survive a container
# recreation, or every Vault row becomes undecryptable. Generate one only when
# the database volume is confirmed absent; an existing database without its key
# is a recovery decision, not something this script may make silently.
if podman volume exists indivisible-db-data; then
  VOLUME_EXISTS=1
else
  rc=$?
  [ "$rc" -eq 1 ] || die "cannot determine whether indivisible-db-data exists (podman exit $rc)"
  VOLUME_EXISTS=0
fi

if [ -f "$KEY_FILE" ]; then
  KEY=$(podman unshare cat "$KEY_FILE") || die "cannot read $KEY_FILE"
else
  [ "$VOLUME_EXISTS" -eq 0 ] ||
    die "$KEY_FILE is missing but the database volume exists; restore the pgsodium key before deploying"
  TMP_KEY="$KEY_FILE.tmp"
  (umask 077; head -c 32 /dev/urandom | od -A n -t x1 | tr -d ' \n' > "$TMP_KEY")
  KEY=$(cat "$TMP_KEY")
  [[ "$KEY" =~ ^[0-9a-f]{64}$ ]] || die "generated key at $TMP_KEY is not 64-character lowercase hex"
  mv "$TMP_KEY" "$KEY_FILE"
  echo "deploy-host: generated pgsodium root key at $KEY_FILE"
fi

[[ "$KEY" =~ ^[0-9a-f]{64}$ ]] || die "$KEY_FILE is not a 64-character lowercase hex key"

# The database runs as container uid 100/gid 101, which rootless Podman maps
# to host subordinate ids. The key is readable only by that user: the deploy
# itself works through `podman unshare`, so the host login cannot read it.
podman unshare chown 100:101 "$KEY_FILE" || die "cannot set $KEY_FILE ownership"
podman unshare chmod 600 "$KEY_FILE" || die "cannot set $KEY_FILE mode"

mkdir -p "$QUADLET_DIR" "$(dirname "$DIGEST_FILE")"
install -m 644 \
  deploy/indivisible.network \
  deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  "$QUADLET_DIR/"

install -m 644 deploy/Caddyfile deploy/init-db.sql "$HOME/.config/indivisible/"
install -m 644 \
  deploy/indivisible-db.container \
  deploy/indivisible-auth.container \
  deploy/indivisible-rest.container \
  deploy/indivisible-storage.container \
  deploy/indivisible-gateway.container \
  deploy/indivisible-fn-*.container \
  "$QUADLET_DIR/"

systemctl --user daemon-reload || die "daemon-reload failed"
systemctl --user start indivisible-network.service || die "network start failed"
systemctl --user start indivisible-db.service || die "db start failed"

for _ in $(seq 1 60); do
  podman exec indivisible-db pg_isready -U postgres -d postgres >/dev/null 2>&1 && break
  sleep 2
done
podman exec indivisible-db pg_isready -U postgres -d postgres >/dev/null 2>&1 ||
  die "local Postgres did not accept connections"

# A fresh host has an empty database. Restore the hosted dump once, before
# auth and storage run their own boot migrations. The dump is the same artifact
# kept for a revert, so the deploy and the recovery path cannot drift apart.
if [ "$(podman exec indivisible-db psql -U postgres -d postgres -At \
  -c "SELECT to_regclass('public.content') IS NOT NULL")" != "t" ]; then
  echo "deploy-host: empty database, restoring $BACKUP_DIR/supabase-hosted.pgcustom"
  podman exec -i indivisible-db pg_restore -U postgres -d postgres \
    --no-owner --no-acl --clean --if-exists \
    < "$BACKUP_DIR/supabase-hosted.pgcustom" || die "dump restore failed"
fi

podman exec -i indivisible-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  < deploy/post-restore-grants.sql || die "grant sync failed"

for unit in auth rest storage gateway; do
  systemctl --user start "indivisible-$unit.service" || die "$unit start failed"
done
# The gateway mounts the Caddyfile above. `start` is a no-op on an active
# unit, so a route added by this deploy (a new edge function) would 404 until
# someone restarted it by hand. Restart it after the file install.
systemctl --user restart indivisible-gateway.service || die "gateway restart failed"

EXPECTED_FUNCTIONS=$(ls deploy/indivisible-fn-*.container | wc -l | tr -d ' ')
for unit in deploy/indivisible-fn-*.container; do
  name=$(basename "$unit" .container)
  # A unit that hit systemd's start limit stays failed even after its cause is
  # fixed. Clear that state so a redeploy can bring it back without an operator.
  systemctl --user reset-failed "$name.service" 2>/dev/null || true
  # Function code is bind-mounted from this checkout, so an already-running
  # unit keeps the previous commit's code until it restarts. `restart` starts
  # a stopped unit and reloads a running one. Twelve units restart together: a
  # blocking start waits for each unit's readiness timeout when one
  # crash-loops, so queue them and let the health gate below be the deploy's
  # readiness signal.
  systemctl --user restart --no-block "$name.service" ||
    echo "deploy-host: $name did not restart" >&2
done

wait_for_data() {
  local code
  for _ in $(seq 1 60); do
    if podman exec indivisible-db pg_isready -U postgres -d postgres >/dev/null 2>&1 &&
      curl -fsS --max-time 5 http://127.0.0.1:9999/health >/dev/null 2>&1; then
      code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:8000/rest/v1/ || true)
      if [ "$code" = "200" ]; then return 0; fi
    fi
    sleep 2
  done
  return 1
}

wait_for_data || die "local data plane did not become healthy"
echo "deploy-host: local data plane healthy"

if [ -f "$DIGEST_FILE" ]; then
  PREV_CONF=$(mktemp)
  cp -p "$DIGEST_FILE" "$PREV_CONF"
fi
if podman container exists indivisible-web; then
  PREV_IMAGE=$(podman inspect indivisible-web --format '{{.Image}}')
  podman tag "$PREV_IMAGE" "$IMAGE:rollback"
  PREV_DIGEST=$(podman image inspect "$PREV_IMAGE" --format '{{.Digest}}' 2>/dev/null || true)
fi

# Rootless Podman refuses a build on a named network ("cannot use networks as
# rootless"), so the build uses the host network. The build-time server reads
# the internal data-plane URL, and the gateway is published on the host's
# loopback; rewrite that one line for the build secret only. The runtime
# EnvironmentFile keeps the container-network name.
BUILD_ENV=$(mktemp)
sed 's#http://indivisible-gateway:8000#http://127.0.0.1:8000#' .env.local > "$BUILD_ENV"
chmod 600 "$BUILD_ENV"
podman build \
  --network=host \
  --secret id=env,src="$BUILD_ENV" \
  --build-arg GITHUB_SHA="$SHA" \
  -t "$IMAGE:$SHA" \
  -t "$IMAGE:latest" \
  -f Containerfile .
rm -f "$BUILD_ENV"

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

curl -fsS --max-time 5 http://127.0.0.1:9999/health >/dev/null || die "local auth health failed"
curl -fsS --max-time 5 http://127.0.0.1:8000/storage/v1/status >/dev/null || die "local storage health failed"
echo "deploy-host: local auth and storage healthy"

# A 307 on an admin route only proves the route handler answered. The editor is
# a client component, so a missing or stale client chunk can still pass every
# page probe. Read the shared-editor marker out of this image's built chunks,
# then fetch the exact chunk from the public origin.
bash "$REPO/scripts/check-editor-bundle.sh" "$IMAGE:$SHA" "$SITE_URL" ||
  die "shared editor bundle check failed"

# A unit can be queued yet still crash-loop (a missing mail key did exactly
# this). Wait for all twelve containers, then fail the deploy rather than
# reporting a stack that is not serving its functions.
functions_running=0
for _ in $(seq 1 30); do
  functions_running=$(podman ps --format '{{.Names}}' | grep -c '^indivisible-fn-' || true)
  [ "$functions_running" -eq "$EXPECTED_FUNCTIONS" ] && break
  sleep 2
done
[ "$functions_running" -eq "$EXPECTED_FUNCTIONS" ] ||
  die "only $functions_running/$EXPECTED_FUNCTIONS function units are running"
echo "deploy-host: $EXPECTED_FUNCTIONS function units running"

# Cron reads its URLs and keys from Vault. A re-created secret with the wrong
# key still exists in `vault.secrets` but decrypts to null, and every job then
# fails at runtime. Check the secrets cron actually reads, plus a recent-failure
# window, so a broken Vault or scheduler stops the deploy instead of a stale
# health response passing it.
vault_readable=$(podman exec indivisible-db psql -U postgres -d postgres -At \
  -c "select count(*) from vault.decrypted_secrets where name in ('ice_alert_app_url','ice_alert_cron_secret','ice_scan_service_key','mobilize_project_url','mobilize_service_key','supabase_functions_url') and decrypted_secret is not null")
[ "$vault_readable" -eq 6 ] || die "only $vault_readable/6 cron Vault secrets decrypt"

cron_jobs=$(podman exec indivisible-db psql -U postgres -d postgres -At \
  -c 'select count(*) from cron.job where active')
[ "$cron_jobs" -gt 0 ] || die "no active cron jobs"

cron_failures=$(podman exec indivisible-db psql -U postgres -d postgres -At \
  -c "select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '30 minutes'")
[ "$cron_failures" -eq 0 ] || die "$cron_failures cron job(s) failed in the last 30 minutes"
echo "deploy-host: Vault and cron healthy ($cron_jobs active jobs)"

# The restore must not silently truncate live content. counts.txt is written
# with the dump; a smaller content table is data loss, not a schema change.
if [ -f "$BACKUP_DIR/counts.txt" ]; then
  expected_content=$(awk '$1 == "public.content" { print $2 }' "$BACKUP_DIR/counts.txt")
  actual_content=$(podman exec indivisible-db psql -U postgres -d postgres -At \
    -c 'select count(*) from public.content')
  if [ -n "$expected_content" ] && [ "$actual_content" -lt "$expected_content" ]; then
    die "content count $actual_content is below the dump's $expected_content"
  fi
fi

CHECK_CODE=000
check_page() {
  local page=$1
  local allowed
  case "$page" in
    /admin/content|/admin/news|/admin/content/new\?type=post) allowed="200 302 307" ;;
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

for page in / /news /newsletters /login /admin/content /admin/news '/admin/content/new?type=post'; do
  check_page "$page" || die "$page answered $CHECK_CODE"
  echo "deploy-host: $page $CHECK_CODE"
done

# Housekeeping after a successful switch. Only this app's old tagged images and
# Podman's dangling layers/build cache are removed; volumes, containers and
# images belonging to other workloads (Foodshare, runners) are never touched.
# A cleanup failure must not fail a deploy that is already serving.
current_id=$(podman image inspect "$IMAGE:$SHA" --format '{{.ID}}' 2>/dev/null || true)
rollback_id=$(podman image inspect "$IMAGE:rollback" --format '{{.ID}}' 2>/dev/null || true)
removed_images=0
while read -r tag id; do
  [ -n "$tag" ] || continue
  case "$tag" in
    "$IMAGE:$SHA"|"$IMAGE:latest"|"$IMAGE:rollback") continue ;;
  esac
  [ "$id" = "$current_id" ] && continue
  [ "$id" = "$rollback_id" ] && continue
  if podman rmi "$tag" >/dev/null 2>&1; then
    removed_images=$((removed_images + 1))
  fi
done < <(podman images --format '{{.Repository}}:{{.Tag}} {{.ID}}' --filter "reference=$IMAGE" 2>/dev/null || true)
podman image prune -f >/dev/null 2>&1 || true
podman builder prune -f --filter until=72h >/dev/null 2>&1 || true
echo "deploy-host: cleanup kept current+rollback images, removed $removed_images old tag(s), pruned dangling layers and build cache older than 72h"

DONE=1
echo "DEPLOY OK $SHA"
