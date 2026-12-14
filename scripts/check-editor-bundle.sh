#!/usr/bin/env bash
# Verify that the built web image contains the shared editor and that the
# deployed site serves the client chunk containing it.
#
# A server-only page probe cannot catch a broken client editor: the admin route
# can answer 307 while the editor chunk is missing or stale. This check reads the
# marker out of the image's built client chunks, then fetches that exact chunk
# from the public origin, so a deploy cannot report success without a served
# editor asset.
set -euo pipefail

MARKER="shared-block-document-editor"
IMAGE="${1:-}"
SITE_URL="${2:-}"

if [ -z "$IMAGE" ] || [ -z "$SITE_URL" ]; then
  echo "usage: $0 <image> <site-url>" >&2
  exit 2
fi

command -v podman >/dev/null || {
  echo "editor bundle check: podman is not installed" >&2
  exit 1
}
command -v curl >/dev/null || {
  echo "editor bundle check: curl is not installed" >&2
  exit 1
}

# Read the chunk path from the image, not from the running container: the
# container may still be on the previous image when this starts.
CHUNK=$(podman run --rm --entrypoint sh "$IMAGE" -c '
  grep -Rls --include="*.js" -- "$1" /app/.next/static 2>/dev/null | head -n 1
' sh "$MARKER")

if [ -z "$CHUNK" ]; then
  echo "editor bundle check: no $MARKER marker in the built client chunks" >&2
  exit 1
fi

case "$CHUNK" in
  /app/.next/static/*) ;;
  *)
    echo "editor bundle check: unexpected chunk path $CHUNK" >&2
    exit 1
    ;;
esac

# The admin editor routes are client-side panels, so their server-rendered
# HTML is a loading shell. Next records the dynamic editor chunk in each
# route's react-loadable manifest; require every editor route to reference the
# same marked chunk.
CHUNK_NAME=$(basename "$CHUNK")
ROUTES=(
  "/app/.next/server/app/admin/content/new/page/react-loadable-manifest.json"
  "/app/.next/server/app/admin/content/[id]/page/react-loadable-manifest.json"
  "/app/.next/server/app/admin/news/page/react-loadable-manifest.json"
)
if ! podman run --rm --entrypoint sh "$IMAGE" -c '
  chunk=$1
  shift
  for manifest in "$@"; do
    [ -f "$manifest" ] || exit 1
    grep -qF -- "$chunk" "$manifest" || exit 1
  done
' sh "$CHUNK_NAME" "${ROUTES[@]}"; then
  echo "editor bundle check: an admin editor route does not reference $CHUNK_NAME" >&2
  exit 1
fi

# The standalone image keeps build output under /app/.next/static; the public
# URL is /_next/static, so rewrite the prefix rather than strip it.
ASSET_PATH="/_next/${CHUNK#/app/.next/}"
SITE_URL=${SITE_URL%/}

# The web unit restarts before the tunnel reconnects. Retry the public fetch
# instead of failing on the first 502/404 from the edge, exactly as the page
# checks do after this script returns.
SERVED=0
for _ in $(seq 1 15); do
  if BODY=$(curl -fsS --max-time 15 "$SITE_URL$ASSET_PATH" 2>/dev/null) &&
    printf '%s' "$BODY" | grep -qF -- "$MARKER"; then
    SERVED=1
    break
  fi
  sleep 2
done

if [ "$SERVED" -ne 1 ]; then
  echo "editor bundle check: $ASSET_PATH is not served with $MARKER by $SITE_URL" >&2
  exit 1
fi

echo "editor bundle check: served $ASSET_PATH"
