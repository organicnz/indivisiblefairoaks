# Self-hosted backend instance (Podman)

The app runs on the owner's `backend` Tailscale node as **rootless Podman**
containers. Docker is not installed and is not used. The public host is
<https://test.indivisiblefairoaks.org>, served through the dedicated Cloudflare
Tunnel; the apex and `www` still 302 to Google Sites and are deliberately
untouched.

The Vercel team is still under its fair-use block
([`vercel-deployment-blocked.md`](./vercel-deployment-blocked.md)); the tunnel
is now the serving path for `test`. The app uses the same hosted Supabase
project as before, so this is real data, not a staging copy.

## Status (2026-12-02)

- Public `https://test.indivisiblefairoaks.org/` — HTTP 200, Cloudflare edge.
- `/api/health` — `ok`, database up, the deployed commit reported there, crawl `ok`,
  no alerts.
- `indivisible-web` container — healthy, 127.0.0.1:3001 → 3000.
- `indivisible-cloudflared` container — active, four registered tunnel
  connections, ingress `http://indivisible-web:3000` (config version 2).
- Apex and `www` — 302 to Google Sites, unchanged.
- Podman vs Docker — all Indivisible runtime and all host containers run on
  Podman; no Docker engine. See "Podman vs Docker verification" below.

## Instance

| Item | Value |
|---|---|
| Tailscale node | `backend` (private address and MagicDNS name intentionally elided) |
| Host | Oracle Cloud ARM, Ubuntu 26.10, 4 vCPU, 23 GiB RAM |
| Container runtime | Rootless Podman 5.8.6; Docker absent |
| Checkout / build context | `/home/organic/dev/indivisiblefairoaks` |
| Runtime | Bun 1.4.5 in images built from this commit (the previous live image used 1.4.4) |
| Build | Next.js 16.4.6 standalone; `/api/health` reports the commit and build time |
| Image | `localhost/indivisible-web:<deployed SHA>` / digest and size from `podman image inspect` |
| Network | `indivisible.network` / `indivisible-network.service` |
| Web container | `indivisible-web` / `indivisible-web.service` |
| Tunnel container | `indivisible-cloudflared` / `indivisible-cloudflared.service` |
| Env | `/home/organic/dev/indivisiblefairoaks/.env.local`, mode `600` |
| Tunnel token env | `/home/organic/.config/indivisible/cloudflared.env`, mode `600` |
| Tunnel | `indivisible-fairoaks` / `<tunnel-uuid>` |
| Tunnel image | `docker.io/cloudflare/cloudflared@sha256:e2fa661d…` |

## Container layout

`deploy/indivisible.network`, `deploy/indivisible-web.container` and
`deploy/indivisible-cloudflared.container` are the canonical Quadlet files.
The live web digest is pinned in the host's
`~/.config/containers/systemd/indivisible-web.container.d/50-image.conf`,
written after each build; the unit's fixed historical tag is the fallback.
They live on the backend at `~/.config/containers/systemd/`; systemd's
Quadlet generator creates the services, and its `default.target.wants` links
make them start at boot. `Linger=yes` is set for `organic`. `systemctl is-enabled` reports
`generated` for these units; that is normal and does not mean they are missing
from boot.

The web container:

- listens on 3000 inside the container; the host publishes only
  `127.0.0.1:3001`, used for local health checks and debugging;
- runs as uid **1001**, with a read-only root filesystem, tmpfs for
  `/tmp`, `.next/cache` and the route cache, all capabilities dropped
  (`CapEff`, `CapPrm` and `CapBnd` are all zero) and `PidsLimit=100`;
- reads the runtime env from `.env.local` via systemd's `EnvironmentFile=`;
- has a lane-aware `bun -e` healthcheck against `/api/health` and the official-free `/api/ice-rapid`; it is currently healthy.

The tunnel container:

- uses `docker.io/cloudflare/cloudflared@sha256:e2fa661d…` on the same Podman network;
- reads only `TUNNEL_TOKEN` from `/home/organic/.config/indivisible/cloudflared.env`;
- uses `http://indivisible-web:3000` as its origin, so no host-network access
  is needed;
- publishes metrics on `127.0.0.1:20241` and runs read-only.

The former host-Bun units are in
`~/.config/systemd/user/indivisible-legacy/` for rollback only. They are not
loaded by the current unit names; the live `indivisible-web.service` and
`indivisible-cloudflared.service` are the Quadlet-generated services.

## Public hostname

The tunnel is remotely managed (`config_src: cloudflare`):

```json
{
  "ingress": [
    {
      "hostname": "test.indivisiblefairoaks.org",
      "service": "http://indivisible-web:3000"
    },
    { "service": "http_status:404" }
  ]
}
```

The DNS record is a **proxied** CNAME:

| Field | Value |
|---|---|
| Record ID | `<cloudflare-record-id>` |
| Name | `test.indivisiblefairoaks.org` |
| Type | CNAME |
| Content | `<tunnel-uuid>.cfargotunnel.com` |
| Proxied | yes |

The apex and `www` are proxied `AAAA 100::` placeholders that 302 to Google
Sites. Do not move them as part of a backend operation; the apex cutover is a
separate decision.

### Exposure and indexing

`test` is intentionally **public**, replacing the public Vercel test URL; there
is no Cloudflare Access policy on it. The origin serves `robots.txt` with
`Disallow: /`, so the host is noindex. If an identity gate is wanted, add a
Cloudflare Access application for `test.indivisiblefairoaks.org`; that is a
separate policy decision, not part of the tunnel.

`/admin` and `/account` return `307` to `/login`; `/login` returns `200`. A
full sign-in was not exercised, so do not claim the session flow is verified.

### Verify

```bash
curl -sSI https://test.indivisiblefairoaks.org/ \
  | grep -iE '^HTTP/|^server:'
# HTTP/2 200, server: cloudflare

curl -sS https://test.indivisiblefairoaks.org/api/health
# status ok, database up, deployment.commit <deployed SHA>, crawl ok, alerts []

ssh backend 'podman ps --format "{{.Names}}\t{{.Status}}" | grep indivisible'
ssh backend 'podman logs --tail 30 indivisible-cloudflared'
# "Updated to new configuration ... http://indivisible-web:3000" and four
# "Registered tunnel connection" lines.
```

The cloudflared ICMP-proxy warning (`ping_group_range`) is benign; the tunnel
does not need ICMP for HTTP ingress.

### Podman vs Docker verification

Run this on `backend` for a host-wide check. It prints no secret values.

```bash
podman info --format 'rootless={{.Host.Security.Rootless}}'
systemctl --user is-active indivisible-web.service indivisible-cloudflared.service
systemctl --user cat indivisible-web.service | grep '^ExecStart='
for c in indivisible-web indivisible-cloudflared; do
  pid=$(podman inspect "$c" --format '{{.State.Pid}}')
  grep -m1 libpod /proc/"$pid"/cgroup
done
ss -ltnp | grep -E ':(3001|20241)\b'
command -v docker || echo 'docker: absent'
systemctl is-active docker containerd 2>&1
ls -l /run/docker.sock /var/run/docker.sock
ls -ld /run/podman
systemctl is-active podman.service
podman ps --format '{{.Names}}'
ps -eo comm=,args= | awk '$1 == "conmon" && /-n supabase-/ { for (i = 1; i <= NF; i++) if ($i == "-n") print $(i + 1) }' | sort -u
for pid in $(pgrep -x bun); do
  printf '%s %s ' "$pid" "$(tr '\0' ' ' < /proc/$pid/cmdline | cut -c1-80)"
  grep -q libpod /proc/$pid/cgroup && echo '[podman]' || echo '[host]'
done
ls -l ~/.config/systemd/user/indivisible-legacy/
systemctl --user cat indivisible-web.service indivisible-cloudflared.service | grep '^ExecStart='
ps -eo comm=,args= | awk '($1 == "bun" && /next start/) || ($1 == "cloudflared" && /--token-file/)'
```

Expected: `rootless=true`; both Indivisible units active; their `ExecStart` is
`/usr/bin/podman run`; both cgroups contain `libpod`; 3001 and 20241 show
`rootlessport`; `docker: absent`; `docker` and `containerd` inactive;
`ls -l` shows `/run/docker.sock` and `/var/run/docker.sock` pointing at
`/run/podman/podman.sock`; `ls -ld /run/podman` is `700 root:root`; the
rootful `podman.service` is active for the Supabase stack; the rootless
`podman ps` names and the process-based Supabase conmon names are Podman; the
Bun/cgroup loop labels container Bun as `[podman]` and any host Bun (the
Foodshare backup, or a host test/script) as `[host]`; the legacy files are
present and the old-process check is empty.

All Indivisible runtime and all host containers are Podman. The rootful
Supabase stack is Podman but not rootless. The Docker-named sockets are the
rootful Podman API, not Docker, and `organic` cannot traverse `/run/podman`
because it is `700 root:root`. Host Bun processes are outside the Indivisible
runtime; they are not Docker.

## Operate

```bash
ssh backend 'systemctl --user status indivisible-web.service indivisible-cloudflared.service'
ssh backend 'podman ps --format "{{.Names}}\t{{.Status}}\t{{.Ports}}" | grep indivisible'
ssh backend 'podman logs --tail 50 indivisible-web'
ssh backend 'podman logs --tail 50 indivisible-cloudflared'
ssh backend 'journalctl --user -u indivisible-web.service -n 50 --no-pager'

# Restart one container. cloudflared reconnects through the same tunnel.
ssh backend 'systemctl --user restart indivisible-web.service'
```

Install the Quadlets on a fresh checkout (the token command prints nothing):

```bash
# The web image must exist first; build it with the next section.
ssh backend 'mkdir -p ~/.config/containers/systemd'
scp deploy/indivisible.network deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  backend:~/.config/containers/systemd/

ssh backend 'podman image exists localhost/indivisible-web:"$(git rev-parse HEAD)" \
  || { echo "build the image first (see Build the image)"; exit 1; }'

ssh backend 'mkdir -p ~/.config/indivisible
  umask 077
  printf "TUNNEL_TOKEN=%s\n" "$(cat ~/.cloudflared/indivisible.token)" \
    > ~/.config/indivisible/cloudflared.env
  chmod 600 ~/.config/indivisible/cloudflared.env
  loginctl enable-linger organic
  systemctl --user daemon-reload
  systemctl --user start indivisible-network.service indivisible-web.service indivisible-cloudflared.service'
```

Do not `enable` the Quadlet units directly; they are generated. The
`[Install]` section plus the generator's `default.target.wants` link is what
starts them at boot.

## Build the image

The image is multi-stage (`Containerfile`): Bun installs and builds Next in the
builder, then only the standalone server, static assets and public directory
are copied into the runtime image. The build sets `NEXT_STANDALONE=1`, so the
normal Vercel/e2e build and `bun run start` keep Next's supported `next start`
path while this image opts into standalone output. The runtime `.env.local` is **not** in the
image; `.containerignore` excludes it, and the build receives it as a
BuildKit secret for the single build step.

From the backend checkout:

```bash
SHA=$(git rev-parse HEAD)
cd /home/organic/dev/indivisiblefairoaks
podman build \
  --secret id=env,src=.env.local \
  --build-arg GITHUB_SHA="$SHA" \
  -t localhost/indivisible-web:"$SHA" \
  -t localhost/indivisible-web:latest \
  -f Containerfile .
podman image inspect localhost/indivisible-web:"$SHA" --format '{{.Digest}}'
```

To reproduce the standalone runtime outside Podman, build with the same flag,
stage the assets Next does not copy, and run the generated server:

```bash
NEXT_STANDALONE=1 bun run build
rm -rf .next/standalone/public .next/standalone/.next/static
cp -R public .next/standalone/public
cp -R .next/static .next/standalone/.next/static
PORT=3031 HOSTNAME=127.0.0.1 bun run start:standalone
```

A normal `bun run build && bun run start` is still the supported non-container
path. The build needs the full `.env.local` because Next prerenders pages that read
Supabase. The secret is mounted at `/app/.env.local` for the build RUN only; it
is not in the image. `.containerignore` excludes `.env*` except the
non-secret `.env.example`, so a future `.env.production` cannot be copied
into the image by `COPY . .`.

The image carries `org.opencontainers.image.source`, `.revision` and
`.version` labels. The revision label is the build SHA; the digest is what the
Quadlet drop-in pins:

```bash
DIGEST=$(podman image inspect localhost/indivisible-web:"$SHA" --format '{{.Digest}}')
mkdir -p ~/.config/containers/systemd/indivisible-web.container.d
printf '[Container]\nImage=localhost/indivisible-web@%s\n' "$DIGEST" \
  > ~/.config/containers/systemd/indivisible-web.container.d/50-image.conf
systemctl --user daemon-reload
systemctl --user restart indivisible-web.service
```

The first Podman cutover image was built from commit `953f86b1` plus the
uncommitted Podman/standalone changes; the next deploy must be from a clean
commit, so the health SHA identifies the exact source.

## Deploy an update

The clean-tree gate is load-bearing: the image build inlines `GITHUB_SHA`, so
deploying uncommitted app code under a commit's SHA would make `/api/health`
lie. `git status --porcelain` catches untracked files too.

```bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
test -z "$(git status --porcelain)" || { echo "commit or remove local changes first"; exit 1; }
bun run lint:check
bun run typecheck
bun vitest run scripts/__tests__/render-backend-env.test.mjs
SHA=$(git rev-parse HEAD)

# Keep the image the current container is using for rollback.
ssh backend 'podman tag "$(podman inspect indivisible-web --format "{{.Image}}")" localhost/indivisible-web:rollback'

rsync -a --delete \
  --exclude node_modules --exclude .next --exclude .git --exclude .vercel \
  --exclude coverage --exclude test-results --exclude playwright-report \
  --exclude '.env*' \
  ./ backend:/home/organic/dev/indivisiblefairoaks/

ENV_TMP=$(mktemp)
HEALTH_TMP=$(mktemp)
trap 'rm -f "$ENV_TMP" "$HEALTH_TMP"' EXIT
umask 077
bun scripts/render-backend-env.mjs --site-url=https://test.indivisiblefairoaks.org > "$ENV_TMP"
test -s "$ENV_TMP"
scp "$ENV_TMP" backend:/home/organic/dev/indivisiblefairoaks/.env.local.tmp
ssh backend 'chmod 600 /home/organic/dev/indivisiblefairoaks/.env.local.tmp && mv /home/organic/dev/indivisiblefairoaks/.env.local.tmp /home/organic/dev/indivisiblefairoaks/.env.local'

# Sync changed Quadlets before daemon-reload; the install does this once, and
# the deploy must keep the running config in step with the repo.
scp deploy/indivisible.network deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  backend:~/.config/containers/systemd/

ssh backend "SHA=$SHA bash -s" <<'EOF'
set -e
cd /home/organic/dev/indivisiblefairoaks
podman build --secret id=env,src=.env.local \
  --build-arg GITHUB_SHA="$SHA" \
  -t localhost/indivisible-web:"$SHA" \
  -t localhost/indivisible-web:latest \
  -f Containerfile .
DIGEST=$(podman image inspect localhost/indivisible-web:"$SHA" --format '{{.Digest}}')
mkdir -p ~/.config/containers/systemd/indivisible-web.container.d
printf '[Container]\nImage=localhost/indivisible-web@%s\n' "$DIGEST" \
  > ~/.config/containers/systemd/indivisible-web.container.d/50-image.conf
systemctl --user daemon-reload
systemctl --user restart indivisible-web.service
systemctl --user restart indivisible-cloudflared.service
EOF

for _ in $(seq 1 20); do
  if ssh backend 'curl -fsS --max-time 5 http://127.0.0.1:3001/api/health' > "$HEALTH_TMP" \
    && grep -q '"status":"ok"' "$HEALTH_TMP" \
    && grep -q "\"commit\":\"$SHA\"" "$HEALTH_TMP"; then
    break
  fi
  sleep 2
done
grep -q '"status":"ok"' "$HEALTH_TMP" && grep -q "\"commit\":\"$SHA\"" "$HEALTH_TMP" \
  || { echo 'post-deploy health check failed'; exit 1; }

ssh backend "cd /home/organic/dev/indivisiblefairoaks && PATH=/home/organic/.bun/bin:\$PATH bun scripts/smoke-archive-2026.mjs --site-url=https://test.indivisiblefairoaks.org --expect-sha=$SHA"

# The same invariant gate the Supabase workflow runs. It is a hard gate, not a
# cleanup step: if a rollback or old image is serving the retired official lane,
# this exits non-zero and names the failing surface.
bun scripts/check-ice-invariant.mjs --site-url=https://test.indivisiblefairoaks.org
```

The image build replaces no host files; the old container keeps serving until
the restart. The deploy copies the three Quadlets into
`~/.config/containers/systemd/` before `daemon-reload`, so a unit change
reaches the generated service; both containers are restarted. The env is
rendered to a private local temp, checked non-empty,
copied to a remote temp, and moved into place at mode `600`; a failed render
cannot truncate the live file. The renderer refuses a TTY, treats empty and
quoted-empty values as absent, and refuses a source missing any required
backend key (`NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`,
`CRON_SECRET`). Optional integrations (Resend, Sentry, PostHog, VAPID) may be
absent.

When the deploy is green, warm the ICE feed once:
`gh workflow run warm-ice-feed.yml`. The workflow is dispatch-only — the hosting
platform that used to emit a deployment event no longer serves the app — and
the first request after a restart would otherwise pay the cold render.

### Federal-lane invariant

The deploy is not complete until this passes against the public host:

```bash
bun scripts/check-ice-invariant.mjs --site-url=https://test.indivisiblefairoaks.org
```

It is the same gate the Supabase workflow runs after every migration/Edge
rollout (`Verify federal-lane invariant`). The Quadlet healthcheck also checks
the public payload for `official`/`officialReleases` keys on every interval,
so a host-only rollback goes unhealthy even if no Supabase workflow runs. The
gate checks the public
`/api/ice-rapid` response for any official lane, the persisted
`ice_rapid_feed_cache` payload for official release-shaped items, zero enabled
federal sources/reports/pages, and the preservation identities: every report
ID in `src/lib/ice-invariant-baseline.json` must still exist in the expected
published/discovery state, and every Fox News and Newsweek baseline report must
still carry its outlet. The disabled `Nationwide web discovery` sentinel is
checked separately. Missing IDs are named in the failure (capped for
readability), so replacing baseline rows with the same count cannot pass.

The baseline is deliberate data. To accept an intentional identity change,
regenerate it, review every diff, and commit the result:

```bash
bun scripts/capture-ice-invariant-baseline.mjs          # dry run: counts only
bun scripts/capture-ice-invariant-baseline.mjs --write  # replace the baseline
```

The three compact negative fixtures extend the checked-in baseline without
writing to the live database:

```bash
bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-official.json
# exit 1: public lane + nested official.items
bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-missing-baseline.json
# exit 1: names the deleted published/Fox News baseline IDs
bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-errors-only.json
# exit 0: official.errors is not an official release item
```

## Environment

The env is a whitelist of the contract in `scripts/vercel-env.mjs`; Vercel
tokens and E2E admin credentials are not copied. Present: the two public
Supabase values, the Supabase service key, the VAPID pair and subject,
`CRON_SECRET`, and `NEXT_PUBLIC_SITE_URL`
(`https://test.indivisiblefairoaks.org`).

Absent, and their consequences:

| Missing name | Effect |
|---|---|
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Contact and order email is not sent. |
| `RESEND_WEBHOOK_SECRET` | `/api/webhooks/resend` rejects delivery events with 400. |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry never initialises; no events are filed. |
| `SENTRY_AUTH_TOKEN` | No source-map upload during the build. |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | PostHog journey events are off. |

The app uses the hosted Supabase project; content and admin actions are real,
not sandboxed.

## Auth email quota

Magic links are sent by the hosted Supabase Auth service, not by this
container. The project-wide ceiling is `rate_limit_email_sent`. The built-in
sender is limited to 2 emails per hour, and that ceiling does not always rise
when custom SMTP is configured, so verify the value instead of assuming it. A
`429 over_email_send_rate_limit` with `email rate limit exceeded` is that
hourly quota, not a broken SMTP server; the same code with `you can only
request this after N seconds` is the per-address cooldown. Raise the ceiling
at Authentication → Rate Limits (or `PATCH /v1/projects/<ref>/config/auth`
with `rate_limit_email_sent`), then wait for the current window before
retrying. The login form names both cases, mirrors the server's per-address
cooldown as a conservative site-wide pause across reloads (a successful send
starts it; the deadline is in localStorage, with no address stored), keeps
password sign-in available for the hourly quota, and preserves a safe intended
destination through an expired-link redirect.

## Health and the crawl

`/api/health` reports the database, the deployed commit and the crawl state.
Observed on 2026-12-02 at 18:37 local, after the Podman cutover: `status: ok`,
`database: up`, the deployed commit, **crawl: ok**, a fresh source, and no alerts.
The container healthcheck is green. Re-check rather than trusting the snapshot:

```bash
curl -sS https://test.indivisiblefairoaks.org/api/health \
  | bun -e 'const j = await Bun.stdin.json(); console.log(j.status, j.crawl?.status, j.crawl?.sourceCrawl?.lastSuccessAt, j.crawl?.alerts)'
```

Do not relax the freshness window or insert a synthetic tick. If it goes stale,
investigate it as its own failure.

## Security and coexistence

- Rootless Podman; Docker is absent. `organic` is still in the legacy `docker`
  group, but nothing uses Docker and Podman does not require that group. The
  host's Docker-named socket symlinks (`/run/docker.sock` and
  `/var/run/docker.sock`) point at the rootful Podman API
  `/run/podman/podman.sock`; that is Podman, not Docker, and `/run/podman` is
  mode `700 root:root`, so `organic` cannot access it.
- The web container runs as uid 1001, read-only, with capabilities dropped,
  `no-new-privileges`, and bounded tmpfs mounts. The image contains no env file
  or tunnel token. The cloudflared container is separate and sees only
  `TUNNEL_TOKEN`; it does not receive the Supabase service key.
- `organic` owns the rootless Podman user and can read the app env and the
  tunnel token. A container escape or a compromise of the Podman user can still
  reach the host user's privileges; the app no longer runs directly as
  `organic`, but do not describe this as full host isolation. Isolating the
  Podman user from the host account remains the next hardening step before
  adding more hostnames or admin surface.
- The tunnel token env file and `.env.local` are mode `600`; the image build
  secret is not persisted.
- The app binds loopback only; the host still accepts SSH and Tailscale.
- Foodshare web (`127.0.0.1:3000`) and its containers were not modified. The
  `indivisible.network` Podman network is separate. Disk was 80% used with
  about 40 GB free after the image build; the image is 369 MB.
- The Vercel analytics beacons were removed from the root layout on 2026-12-07:
  their endpoints answered 404 on this host and no pageview data was collected.

## Rollback

### Back to the host Bun units

The old units and the old `.next` build are still present. They are not loaded
while the Quadlet services exist, because the names collide.

```bash
ssh backend 'systemctl --user stop indivisible-cloudflared.service indivisible-web.service
  mkdir -p ~/.config/containers/systemd/legacy
  mv ~/.config/containers/systemd/indivisible-web.container \
     ~/.config/containers/systemd/indivisible-cloudflared.container \
     ~/.config/containers/systemd/indivisible-web.container.d \
     ~/.config/containers/systemd/legacy/
  systemctl --user daemon-reload
  cp ~/.config/systemd/user/indivisible-legacy/*.service ~/.config/systemd/user/
  systemctl --user daemon-reload
  systemctl --user enable --now indivisible-web.service indivisible-cloudflared.service'
```

Then point the tunnel back at the host port with the config helper
(`http://127.0.0.1:3001`) before relying on the old connector. The old
connector uses `~/.cloudflared/indivisible.token`; the old web service binds
`127.0.0.1:3001`. Verify local 200, then public 200.

### Back to the previous image

If only the new image is bad, point the drop-in at the previous image's
digest; the Quadlet is digest-pinned, so moving `:latest` alone would not
change the service:

```bash
ssh backend 'DIGEST=$(podman image inspect localhost/indivisible-web:rollback --format "{{.Digest}}")
  printf "[Container]\nImage=localhost/indivisible-web@%s\n" "$DIGEST" \
    > ~/.config/containers/systemd/indivisible-web.container.d/50-image.conf
  systemctl --user daemon-reload
  systemctl --user restart indivisible-web.service'
```

The digest drop-in is updated only after a successful build; the old container
keeps serving until the restart.

There is no Vercel rollback. The deployment lane, `vercel.json` and both manual
Vercel workflows were removed on 2026-12-07, and the team block was never
lifted; the previous image in the section above is the rollback.

## Checklist

- [ ] `systemctl --user status indivisible-web.service indivisible-cloudflared.service`
- [ ] `podman ps` shows both containers healthy/active
- [ ] `curl -sS http://127.0.0.1:3001/api/health` → `ok` and the expected commit
- [ ] `curl -sSI https://test.indivisiblefairoaks.org/` → 200 from the host
- [ ] `podman logs indivisible-cloudflared` shows four connections and the
      `indivisible-web:3000` ingress
- [ ] apex and `www` still 302 to Google Sites
- [ ] archive smoke passes with the deployed SHA
- [ ] `bun scripts/check-ice-invariant.mjs --site-url=https://test.indivisiblefairoaks.org` passes
- [ ] `command -v docker` is empty; `docker` and `containerd` are inactive
- [ ] `ls -l` shows `/run/docker.sock` and `/var/run/docker.sock` pointing
      at `/run/podman/podman.sock`; `/run/podman` is `700 root:root`
- [ ] the Bun/cgroup loop labels every container Bun `[podman]`; any `[host]`
      Bun is outside the Indivisible runtime
- [ ] the legacy files exist and the old-process check is empty
