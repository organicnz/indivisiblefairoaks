# Self-hosted backend instance (Podman)

The app runs on the owner's `macbook-omarchy-intel` Tailscale node as **rootless
Podman** containers. The Docker CLI is present and `docker.socket` is active,
but the Docker engine is inactive and no Docker container exists. Podman owns
every Indivisible container. The public host is
<https://test.indivisiblefairoaks.org>, served through the dedicated Cloudflare
Tunnel; the apex and `www` still 302 to Google Sites and are deliberately
untouched.

The hosted Supabase project is unchanged. This is the real database, not a
staging copy.

## Status (2026-12-12)

- Public `https://test.indivisiblefairoaks.org/` — HTTP 200 through Cloudflare.
- `/api/health` — `ok`, database up, the deployed commit, crawl `stale` (the
  known ICE watchdog quota failure, issue #235; it is not caused by this host).
- Private `https://macbook-omarchy-intel.tailnet-7aa4.ts.net:2222/` — HTTP 200, tailnet
  only.
- `indivisible-web` — healthy, 127.0.0.1:3001 → 3000, read-only, uid 1001, zero
  effective capabilities, `PidsLimit=100`.
- `indivisible-cloudflared` — active, four registered tunnel connections,
  ingress `http://indivisible-web:3000`.
- The Oracle `backend` app stack was removed on 2026-12-12. Foodshare,
  Supabase, and the ghrunner fleet were not touched.
- Apex and `www` still 302 to Google Sites.

## Instance

| Item | Value |
|---|---|
| Tailscale node | `macbook-omarchy-intel` (`100.93.127.25`) |
| Host | Apple MacBook Pro 14,1, Omarchy Linux, x86_64, 4 vCPU, 7.6 GiB RAM |
| Container runtime | Rootless Podman 6.2.1; Docker engine inactive, CLI present |
| Checkout / build context | `/home/organic/dev/indivisiblefairoaks` |
| Runtime | Bun 1.4.5 in images built from the checkout commit |
| Build | Next.js 16 standalone; `/api/health` reports the commit and build time |
| Image | `localhost/indivisible-web:<deployed SHA>` |
| Image digest | from `podman image inspect`; pinned in `50-image.conf` |
| Env | `/home/organic/dev/indivisiblefairoaks/.env.local`, mode `600` |
| Tunnel token env | `/home/organic/.config/indivisible/cloudflared.env`, mode `600` |
| Network | `indivisible.network` / `indivisible-network.service` |
| Web container | `indivisible-web` / `indivisible-web.service` |
| Tunnel container | `indivisible-cloudflared` / `indivisible-cloudflared.service` |
| Linger | `Linger=yes` for `organic` |

The host is a laptop. It stays awake on external power:
`/etc/systemd/logind.conf.d/99-indivisible.conf` sets
`HandleLidSwitchExternalPower=ignore` and `HandleLidSwitchDocked=ignore`.
On battery, the normal lid behaviour still applies. The public site is down
while the laptop is asleep or powered off. The lid setting is configured but
has not been tested by physically closing the lid.

## Container layout

`deploy/indivisible.network`, `deploy/indivisible-web.container` and
`deploy/indivisible-cloudflared.container` are the canonical Quadlet files.
They live on the host at `~/.config/containers/systemd/`; the systemd Quadlet
generator creates the services, and its `default.target.wants` links start them
at boot. The live image is pinned by digest in
`~/.config/containers/systemd/indivisible-web.container.d/50-image.conf`,
written after each build. The unit's fixed tag `953f86b1` is a historical
placeholder, not a tag built on this host; the digest drop-in is mandatory.

The web container:

- listens on 3000 inside the container; the host publishes only
  `127.0.0.1:3001`, used for local health checks, debugging, and the Tailscale
  Serve proxy;
- runs as uid **1001**, with a read-only root filesystem, tmpfs for `/tmp`,
  `.next/cache` and the route cache, all capabilities dropped (`CapEff`,
  `CapPrm` and `CapBnd` are all zero), and `PidsLimit=100`;
- reads the runtime env from `.env.local` through systemd's `EnvironmentFile=`;
- has a lane-aware `bun -e` healthcheck against `/api/health` and the
  official-free `/api/ice-rapid`.

The tunnel container:

- uses the pinned `docker.io/cloudflare/cloudflared` digest on the same Podman
  network;
- reads only `TUNNEL_TOKEN` from `~/.config/indivisible/cloudflared.env`;
- uses `http://indivisible-web:3000` as its origin;
- publishes metrics on `127.0.0.1:20241` and runs read-only.

## Public hostname

The tunnel is remotely managed (`config_src: cloudflare`) and its ingress is
unchanged: `test.indivisiblefairoaks.org` → `http://indivisible-web:3000`.
The DNS record is a proxied CNAME to `<tunnel-uuid>.cfargotunnel.com`.

The apex and `www` are proxied `AAAA 100::` placeholders that 302 to Google
Sites. Do not move them as part of a backend operation; the apex cutover is a
separate decision.

`test` is public and noindex (`robots.txt` is `Disallow: /`). It has no
Cloudflare Access policy. `/admin` and `/account` redirect to `/login`.

## Private Tailscale host

`tailscale serve` proxies the loopback web port to the tailnet:

```bash
tailscale serve --bg --https=2222 3001
```

The working private URL is
<https://macbook-omarchy-intel.tailnet-7aa4.ts.net:2222>.

The tailnet policy allows inbound TCP **22 and 2222** to this host and denies
443. The host keeps a 443 Serve configuration, but it is unreachable until the
policy adds 443. To use the short URL, add an ACL rule for
`macbook-omarchy-intel:443` (or `tag:server:443`) under `acls` in the tailnet policy.
Until then, use 2222.

UFW is active. It allows 443 and 2222 only on `tailscale0`; it does not open
either port on the LAN or the public internet:

```bash
sudo ufw allow in on tailscale0 to any port 443 proto tcp
sudo ufw allow in on tailscale0 to any port 2222 proto tcp
```

## Verify

```bash
curl -sSI https://test.indivisiblefairoaks.org/ | grep -iE '^HTTP/|^server:'
# HTTP/2 200, server: cloudflare

curl -sS https://test.indivisiblefairoaks.org/api/health
# status ok, database up, deployment.commit <deployed SHA>, crawl state

ssh organic@macbook-omarchy-intel 'podman ps --format "{{.Names}}\t{{.Status}}" | grep indivisible'
ssh organic@macbook-omarchy-intel 'podman logs --tail 30 indivisible-cloudflared'
# four "Registered tunnel connection" lines and the indivisible-web:3000 ingress

curl -sS https://macbook-omarchy-intel.tailnet-7aa4.ts.net:2222/api/health
# status ok, the same commit, database up
```

The cloudflared ICMP-proxy warning (`ping_group_range`) is benign; the tunnel
does not need ICMP for HTTP ingress.

## Operate

```bash
ssh organic@macbook-omarchy-intel 'systemctl --user status indivisible-web.service indivisible-cloudflared.service'
ssh organic@macbook-omarchy-intel 'podman ps --format "{{.Names}}\t{{.Status}}\t{{.Ports}}" | grep indivisible'
ssh organic@macbook-omarchy-intel 'podman logs --tail 50 indivisible-web'
ssh organic@macbook-omarchy-intel 'journalctl --user -u indivisible-web.service -n 50 --no-pager'

# Restart one container. cloudflared reconnects through the same tunnel.
ssh organic@macbook-omarchy-intel 'systemctl --user restart indivisible-web.service'
```

Do not `enable` the Quadlet units directly; they are generated. The
`[Install]` section plus the generator's `default.target.wants` link is what
starts them at boot.

## Build the image

The image is multi-stage (`Containerfile`): Bun installs and builds Next in the
builder, then only the standalone server, static assets and public directory
are copied into the runtime image. The build sets `NEXT_STANDALONE=1`. The
runtime `.env.local` is **not** in the image; `.containerignore` excludes it,
and the build receives it as a BuildKit secret for the single build step.

From the checkout on the host:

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

The build needs the full `.env.local` because Next prerenders pages that read
Supabase. The secret is mounted at `/app/.env.local` for the build RUN only; it
is not in the image. A normal `bun run build && bun run start` remains the
supported non-container path.

## First-time install

The deploy section assumes the host already has the Quadlets, the tunnel token,
the app env, and an image. To rebuild a fresh host:

1. Clone the checkout and create the directories:

   ```bash
   ssh organic@macbook-omarchy-intel 'git clone https://github.com/organicnz/indivisiblefairoaks.git /home/organic/dev/indivisiblefairoaks'
   ssh organic@macbook-omarchy-intel 'cd /home/organic/dev/indivisiblefairoaks && git checkout main'
   ssh organic@macbook-omarchy-intel 'mkdir -p ~/.config/containers/systemd ~/.config/indivisible'
   scp deploy/indivisible.network deploy/indivisible-web.container \
     deploy/indivisible-cloudflared.container \
     organic@macbook-omarchy-intel:/home/organic/.config/containers/systemd/
   ```

2. Restore the tunnel token. It is not in git. Read it from the Cloudflare Zero
   Trust dashboard (Networks → Tunnels → the tunnel → Configure) and write it
   without echoing it:

   ```bash
   ssh -t organic@macbook-omarchy-intel 'umask 077; read -rsp "Tunnel token: " T; printf "TUNNEL_TOKEN=%s\n" "$T" > ~/.config/indivisible/cloudflared.env'
   ```

3. Restore the app env before the first build. Render it on the workstation and
   copy it at mode `600`; the deploy section has the exact commands.

4. Build the image and pin the digest (`Build the image`, then the drop-in in
   `Deploy an update`).

5. Enable linger and start the units:

   ```bash
   ssh organic@macbook-omarchy-intel 'loginctl enable-linger organic
     systemctl --user daemon-reload
     systemctl --user start indivisible-network.service indivisible-web.service
     for _ in $(seq 1 30); do curl -fsS --max-time 3 http://127.0.0.1:3001/api/health && break; sleep 2; done
     systemctl --user start indivisible-cloudflared.service'
   ```

   Then expose the private Tailscale URL. The tailnet policy must allow TCP
   2222 to this node; port 443 stays blocked until the ACL rule from `Private
   URL` is added.

   ```bash
   ssh organic@macbook-omarchy-intel 'tailscale serve --bg --https=2222 http://127.0.0.1:3001'
   ssh organic@macbook-omarchy-intel 'tailscale serve status'
   ```

## Deploy an update

The clean-tree gate is load-bearing: the image build inlines `GITHUB_SHA`, so
deploying uncommitted app code under a commit's SHA would make `/api/health`
lie. `git status --porcelain` catches untracked files too. Push the commit
first: the host fetches that SHA, and its checkout and its health report agree.

```bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
test -z "$(git status --porcelain)" || { echo "commit or remove local changes first"; exit 1; }
bun run lint:check
bun run typecheck
bun vitest run scripts/__tests__/render-backend-env.test.mjs
git push origin main
SHA=$(git rev-parse HEAD)

# Keep the image the current container is using for rollback. A fresh host has
# no container yet; the first deploy has no rollback image.
if ssh organic@macbook-omarchy-intel 'podman container exists indivisible-web'; then
  ssh organic@macbook-omarchy-intel 'podman tag "$(podman inspect indivisible-web --format "{{.Image}}")" localhost/indivisible-web:rollback'
fi

ssh organic@macbook-omarchy-intel "cd /home/organic/dev/indivisiblefairoaks && git fetch origin && git checkout --detach $SHA"

ENV_TMP=$(mktemp)
HEALTH_TMP=$(mktemp)
trap 'rm -f "$ENV_TMP" "$HEALTH_TMP"' EXIT
umask 077
bun scripts/render-backend-env.mjs --site-url=https://test.indivisiblefairoaks.org > "$ENV_TMP"
test -s "$ENV_TMP"
scp "$ENV_TMP" organic@macbook-omarchy-intel:/home/organic/dev/indivisiblefairoaks/.env.local.tmp
ssh organic@macbook-omarchy-intel 'chmod 600 /home/organic/dev/indivisiblefairoaks/.env.local.tmp && mv /home/organic/dev/indivisiblefairoaks/.env.local.tmp /home/organic/dev/indivisiblefairoaks/.env.local'

scp deploy/indivisible.network deploy/indivisible-web.container \
  deploy/indivisible-cloudflared.container \
  organic@macbook-omarchy-intel:/home/organic/.config/containers/systemd/

ssh organic@macbook-omarchy-intel "SHA=$SHA bash -s" <<'EOF'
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
  if ssh organic@macbook-omarchy-intel 'curl -fsS --max-time 5 http://127.0.0.1:3001/api/health' > "$HEALTH_TMP" \
    && grep -q '"status":"ok"' "$HEALTH_TMP" \
    && grep -q "\"commit\":\"$SHA\"" "$HEALTH_TMP"; then
    break
  fi
  sleep 2
done
grep -q '"status":"ok"' "$HEALTH_TMP" && grep -q "\"commit\":\"$SHA\"" "$HEALTH_TMP" \
  || { echo 'post-deploy health check failed'; exit 1; }

# The host runs the app in a container; it has no host Bun. Run the smoke from
# the workstation checkout.
bun scripts/smoke-archive-2026.mjs --site-url=https://test.indivisiblefairoaks.org --expect-sha="$SHA"

# The same invariant gate the Supabase workflow runs. It is a hard gate, not a
# cleanup step: if a rollback or old image is serving the retired official lane,
# this exits non-zero and names the failing surface.
bun scripts/check-ice-invariant.mjs --site-url=https://test.indivisiblefairoaks.org
```

The image build replaces no host files; the old container keeps serving until
the restart. Both containers are restarted. The env is rendered to a private
local temp, checked non-empty, copied to a remote temp, and moved into place at
mode `600`; a failed render cannot truncate the live file. The renderer refuses
a TTY, treats empty and quoted-empty values as absent, and refuses a source
missing any required backend key
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SECRET_KEY`, `CRON_SECRET`). Optional integrations (Resend, Sentry,
PostHog, VAPID) may be absent.

When the deploy is green, warm the ICE feed once:
`gh workflow run warm-ice-feed.yml`. The workflow is dispatch-only; the first
request after a restart would otherwise pay the cold render.

## Environment

The env is a whitelist of the contract in `scripts/env-contract.mjs`; E2E
admin credentials and developer-only tokens are not copied. Present: the two
public Supabase values, the Supabase service key, the VAPID pair and subject,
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
Observed after the move: `status: ok`, `database: up`, the deployed commit,
**crawl: stale**, with the source crawl's last attempt failed and
the discovery pass fresh. The stale crawl is the known AI-provider quota
failure tracked in issue #235, not a host failure. Do not relax the freshness
window or insert a synthetic tick. If it goes stale for a different reason,
investigate it as its own failure.

## Security and coexistence

- Rootless Podman; the Docker engine is inactive, though its CLI and socket are
  present and no Docker container is used. The web container runs as uid 1001,
  read-only, with all capabilities dropped, `no-new-privileges`, and bounded
  tmpfs mounts. The image contains no env file or tunnel token. The cloudflared
  container is separate and sees only `TUNNEL_TOKEN`; it does not receive the
  Supabase service key.
- `organic` owns the rootless Podman user and can read the app env and the
  tunnel token. A container escape or a compromise of the Podman user can still
  reach the host user's privileges. Isolating the Podman user from the host
  account remains the next hardening step.
- The tunnel token env file and `.env.local` are mode `600`; the image build
  secret is not persisted.
- The app binds loopback only. The host accepts SSH over Tailscale. UFW allows
  443 and 2222 only on `tailscale0`.
- The laptop must stay awake to serve the public host. The logind drop-in keeps
  it awake with the lid closed on external power; on battery it can sleep.

## Tailnet policy

The current policy allows only TCP 22 and 2222 to `macbook-omarchy-intel` from the
owner's Macs and the ghrunner nodes. That is why the 443 Serve endpoint is not
reachable. To use the short URL, add an ACL rule under `acls` in the Tailscale
admin console:

```json
{
  "action": "accept",
  "src": ["autogroup:member"],
  "dst": ["macbook-omarchy-intel:443"]
}
```

Changing the policy is a separate access decision, not part of a deploy.

## Oracle cleanup (2026-12-12)

The app was removed from the Oracle `backend` host after the MacBook passed
local health, the private URL, public health, archive smoke, and the federal
lane invariant:

- `indivisible-web` and `indivisible-cloudflared` units and containers;
- the three Quadlets and the digest drop-in;
- every `localhost/indivisible-web` image and the `systemd-indivisible` network;
- the tunnel-token env file and `~/.cloudflared/indivisible.token`;
- the legacy units and the 2.1 GB checkout, including its `.env.local`.

Foodshare, the rootful Supabase stack, and the ghrunner fleet were not touched.
`backend` no longer listens on 3001 or 20241 and has no Indivisible app unit,
container, image, or network. One root-owned CI runner unit remains:
`actions.runner.organicnz-indivisiblefairoaks.backend-runner.service` and its
`.service.d/recovery.conf`. It is disabled and inactive, and the repository has
no runner registered; deleting it needs root on that host, which this workflow
does not have. `/home/organic/actions-runner` holds Foodshare's registration and
was not changed.

## Rollback

The Oracle images were deleted, so a rollback is a rebuild, not a tag switch.
On the MacBook, the deploy tags the running image `:rollback` before it builds.
The first deploy on a fresh host has no such tag. If the new image is bad:

```bash
ssh organic@macbook-omarchy-intel 'DIGEST=$(podman image inspect localhost/indivisible-web:rollback --format "{{.Digest}}")
  printf "[Container]\nImage=localhost/indivisible-web@%s\n" "$DIGEST" \
    > ~/.config/containers/systemd/indivisible-web.container.d/50-image.conf
  systemctl --user daemon-reload
  systemctl --user restart indivisible-web.service'
```

The digest drop-in is updated only after a successful build; the old container
keeps serving until the restart.

There is no Vercel rollback. The deployment lane, `vercel.json` and both manual
Vercel workflows were removed on 2026-12-07, and the team block was never
lifted.

## Checklist

- [ ] `systemctl --user status indivisible-web.service indivisible-cloudflared.service`
- [ ] `podman ps` shows both containers healthy/active
- [ ] `curl -sS http://127.0.0.1:3001/api/health` → `ok` and the expected commit
- [ ] `curl -sS https://macbook-omarchy-intel.tailnet-7aa4.ts.net:2222/api/health` → `ok`
- [ ] `curl -sSI https://test.indivisiblefairoaks.org/` → 200 from the host
- [ ] `podman logs indivisible-cloudflared` shows four connections and the
      `indivisible-web:3000` ingress
- [ ] apex and `www` still 302 to Google Sites
- [ ] archive smoke passes with the deployed SHA
- [ ] `bun scripts/check-ice-invariant.mjs --site-url=https://test.indivisiblefairoaks.org` passes
- [ ] `systemctl is-active docker` says `inactive`; no Docker container is used
- [ ] the web container's `CapEff`, `CapPrm` and `CapBnd` are zero
- [ ] `loginctl show-user organic -p Linger` says `yes`
- [ ] `systemd-analyze cat-config systemd/logind.conf` includes the lid drop-in

## History: Oracle backend (removed 2026-12-12)

Before the move the app ran on the owner's `backend` Tailscale node: Oracle
Cloud ARM, Ubuntu 26.10, 4 vCPU, 23 GiB RAM, rootless Podman. That host still
runs Foodshare and the rootful Supabase development stack; it no longer serves
Indivisible. The app's checkout, images, units, tunnel token, and env were
removed from it on 2026-12-12.
