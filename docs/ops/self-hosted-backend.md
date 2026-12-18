# Self-hosted backend instance (Podman)

The app runs on the owner's `macbook-omarchy-intel` Tailscale node as **rootless
Podman** containers. The Docker CLI is present and `docker.socket` is active,
but the Docker engine is inactive and no Docker container exists. Podman owns
every Indivisible container. The public host is
<https://test.indivisiblefairoaks.org>, served through the dedicated Cloudflare
Tunnel; the apex and `www` still 302 to Google Sites and are deliberately
untouched.

The data plane is local too: Postgres, GoTrue auth, PostgREST and Storage run
as host-managed Podman units on the same machine. The browser reaches them
through this site's `/api/supabase` proxy; server code reaches the gateway at
`http://indivisible-gateway:8000` on the Podman network. The old hosted
Supabase project is retained only as the source of the migration dump and the
saved `app.env.hosted-backup`; nothing in the serving path contacts it. The
hosted `Supabase` workflow is manual-dispatch only, so a normal merge cannot
write to the frozen rollback project.

The single off-host application edge is outbound mail: GoTrue sends magic
links and the app sends contact mail through Resend SMTP. It is disabled on this
host until the owner supplies a mail key. Public DNS/TLS is the platform edge
(Cloudflare proxies the tunnel); it stores no content and authenticates no
admin.

## Status (2026-12-14, cutover)

- Public `https://test.indivisiblefairoaks.org/` — HTTP 200 through Cloudflare; `/api/health` names the deployed commit.
- `/api/health` — `database: up` against `indivisible-db`; `/news`, `/newsletters` and `/about` — 200.
- Restored rows match the pre-cutover dump: content 15, newsletters 4, events 7,
  faqs 7, data points 850, auth users 10, storage objects 818.
- A seeded admin signed in through the live form, answered the TOTP challenge and
  reached `/admin/crm` with a session; no redirect loop.
- The shared block editor was exercised on this host through the real admin UI.
  A draft post and a scheduled bulletin each authored all eleven block types,
  saved, reloaded with every field and the block order identical, then published.
  The post rendered on `/news` and its article URL, the bulletin on
  `/newsletters` and its issue URL, from the host's Postgres and storage. The test
  rows were removed and the counts returned to the values above.
- The public bundle contains no project hostname (`mojsubkqjdruhpxbzgme`); the
  only `supabase.co` strings are the auth SDK's vendor allow-list and a form
  placeholder. The runtime env has no hosted URL or key.
- `/api/health` also reports crawl `stale` (the known ICE watchdog quota
  failure, issue #235; it is not caused by this host).
- Private `https://macbook-omarchy-intel.tailnet-7aa4.ts.net:2222/` — HTTP 200, tailnet
  only.
- `indivisible-web` — healthy, 127.0.0.1:3001 → 3000, read-only, uid 1001, zero
  effective capabilities, `PidsLimit=100`.
- `indivisible-cloudflared` — active, four registered tunnel connections,
  ingress `http://indivisible-web:3000`.
- `indivisible-db` — Postgres 17 (`supabase/postgres`), 127.0.0.1:5432, volume
  `indivisible-db-data`; holds the restored hosted dump.
- `indivisible-auth` — GoTrue v2.199.0, 127.0.0.1:9999, same `auth.users`,
  bcrypt hashes and MFA rows as the hosted project.
- `indivisible-rest` — PostgREST v12.2.12, 127.0.0.1:3000, RLS unchanged.
- `indivisible-storage` — Storage API v1.109.2, 127.0.0.1:5000, file backend in
  `indivisible-storage-data`; objects copied from the hosted buckets.
- `indivisible-gateway` — Caddy 2.10, 127.0.0.1:8000, routes `/auth/v1`,
  `/rest/v1`, `/storage/v1` and each `/functions/v1/<name>`.
- `indivisible-fn-*` — one Deno 2.5 container per edge function (thirteen);
  Caddy routes each function's path to its own listener on 9000.
- `notify-registration` — the new-registration notifier. `/api/auth/registration-context`
  captures device details, Cloudflare IP geography and (only when permission is
  already granted) precise browser coordinates before sign-up; the
  `auth.users` AFTER INSERT trigger queues a row and calls the function, which
  emails the admin with device, browser, precise and approximate location.
- The Oracle `backend` app stack was removed on 2026-12-12. Foodshare,
  Supabase, and the ghrunner fleet were not touched.
- Apex and `www` still 302 to Google Sites.

## Instance

| Item                     | Value                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| Tailscale node           | `macbook-omarchy-intel` (`100.93.127.25`)                                                           |
| Host                     | Apple MacBook Pro 14,1, Omarchy Linux, x86_64, 4 vCPU, 7.6 GiB RAM                                  |
| Container runtime        | Rootless Podman 6.2.1; Docker engine inactive, CLI present                                          |
| Checkout / build context | `/home/organic/dev/indivisiblefairoaks`                                                             |
| Runtime                  | Bun 1.4.5 in images built from the checkout commit                                                  |
| Build                    | Next.js 16 standalone; `/api/health` reports the commit and build time                              |
| Image                    | `localhost/indivisible-web:<deployed SHA>`                                                          |
| Image digest             | from `podman image inspect`; pinned in `50-image.conf`                                              |
| Env source of truth      | `~/.config/indivisible/app.env`, mode `600`; the deploy copies it into the checkout as `.env.local` |
| Tunnel token env         | `/home/organic/.config/indivisible/cloudflared.env`, mode `600`                                     |
| Network                  | `indivisible.network` / `indivisible-network.service`                                               |
| Web container            | `indivisible-web` / `indivisible-web.service`                                                       |
| Tunnel container         | `indivisible-cloudflared` / `indivisible-cloudflared.service`                                       |
| Linger                   | `Linger=yes` for `organic`                                                                          |

The host is a laptop. It stays awake on external power:
`/etc/systemd/logind.conf.d/99-indivisible.conf` sets
`HandleLidSwitchExternalPower=ignore` and `HandleLidSwitchDocked=ignore`.
On battery, the normal lid behaviour still applies. The public site is down
while the laptop is asleep or powered off. The lid setting is configured but
has not been tested by physically closing the lid.

## Container layout

`deploy/indivisible.network`, `deploy/indivisible-web.container`,
`deploy/indivisible-cloudflared.container`, the five data-plane Quadlets
(`db`, `auth`, `rest`, `storage`, `gateway`) and one
`deploy/indivisible-fn-<name>.container` per edge function are the canonical
Quadlet files.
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

## Restored Vault and cron

The dump carried `vault.secrets` encrypted with the hosted project's pgsodium
key. A local Postgres cannot decrypt that ciphertext, and every `pg_cron` job
that read a Vault URL failed with `invalid ciphertext` until the six functional
secrets were deleted and recreated with `vault.create_secret`: the app URL
(`http://indivisible-web:3000`), the functions URL
(`http://indivisible-gateway:8000/functions/v1`), the Mobilize project URL, the
cron secret and the two service keys. The Cloudflare-token rows are unused by
cron and remain undecryptable; they are not in any serving path.

The root key itself lives outside the data volume. `indivisible-db` mounts
`~/.config/indivisible/pgsodium_root.key` read-only at
`/etc/postgresql-custom/pgsodium_root.key`; the deploy generates it only when
the database volume is confirmed absent, validates it as 64 lowercase hex
characters, and refuses to start when the volume exists without a valid key.
The key is owned by the container's `postgres` user (container uid 100) and is
mode `600`; the deploy reads and changes it through `podman unshare`, so the
host login cannot read it. Back up that file with the data volume: if it is
lost, every Vault row becomes undecryptable and the six functional secrets
must be deleted and recreated with `vault.create_secret`, as above.

## Mail is not configured on this host

Magic-link and contact mail are disabled pending a user-supplied mail key.
There is no SMTP password and no Resend key in the host env. GoTrue's
magic-link path is disabled, and `notify-contact` answers
`503 {"error":"email_not_configured"}` instead of crash-looping. Password plus
TOTP sign-in works and is what the admin check exercises. Add
`GOTRUE_SMTP_PASS` and `RESEND_API_KEY` to the host env to enable mail. This is
the single known off-host application edge that needs a credential from the
owner; public DNS/TLS is handled by Cloudflare and is not an app dependency.

## Off-host edges, and only these

| Edge                          | Why it stays off-host                                                                                                                                | Evidence                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Outbound mail (disabled)      | When enabled, GoTrue sends magic links and the app sends contact mail through Resend SMTP. There is no mail key on this host, so both paths are off. | `GOTRUE_SMTP_PASS` and `RESEND_API_KEY` are empty; `notify-contact` returns `503 email_not_configured`.                        |
| Public DNS and TLS (platform) | Cloudflare answers `test.indivisiblefairoaks.org` and terminates TLS in front of the tunnel.                                                         | `getent hosts test.indivisiblefairoaks.org` returns Cloudflare addresses; the tunnel ingress is `http://indivisible-web:3000`. |

No other request leaves the host. Content reads and writes use PostgREST and
Postgres on the Podman network, auth uses the local GoTrue, storage uses the
local Storage API and volume, and server-side reads use
`http://indivisible-gateway:8000`. The old Supabase project is not in any path;
it is kept only as the dump source and as `app.env.hosted-backup` for a
one-deploy revert.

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
# Rootless Podman cannot build on a named network. Use the host network and
# point the build-time server at the gateway's loopback port; the runtime env
# keeps the container-network name.
BUILD_ENV=$(mktemp)
sed 's#http://indivisible-gateway:8000#http://127.0.0.1:8000#' .env.local > "$BUILD_ENV"
podman build \
  --network=host \
  --secret id=env,src="$BUILD_ENV" \
  --build-arg GITHUB_SHA="$SHA" \
  -t localhost/indivisible-web:"$SHA" \
  -t localhost/indivisible-web:latest \
  -f Containerfile .
rm -f "$BUILD_ENV"
podman image inspect localhost/indivisible-web:"$SHA" --format '{{.Digest}}'
```

The build needs the full `.env.local` because Next prerenders pages that read
Supabase. The secret is mounted at `/app/.env.local` for the build RUN only; it
is not in the image. A normal `bun run build && bun run start` remains the
supported non-container path.

## First-time install

The deploy section assumes the host has the tunnel token and the app env; the
Quadlets, data-plane units and image come from the deploy. To rebuild a fresh host:

1. Clone the checkout. The deploy installs the Quadlets and creates the
   directories it needs:

   ```bash
   ssh organic@macbook-omarchy-intel 'git clone https://github.com/organicnz/indivisiblefairoaks.git /home/organic/dev/indivisiblefairoaks'
   ssh organic@macbook-omarchy-intel 'cd /home/organic/dev/indivisiblefairoaks && git checkout main'
   ```

2. Restore the tunnel token. It is not in git. Read it from the Cloudflare Zero
   Trust dashboard (Networks → Tunnels → the tunnel → Configure) and write it
   without echoing it:

   ```bash
   ssh -t organic@macbook-omarchy-intel 'umask 077; read -rsp "Tunnel token: " T; printf "TUNNEL_TOKEN=%s\n" "$T" > ~/.config/indivisible/cloudflared.env'
   ```

3. Create the host-owned env before the first build. Render it once on a
   workstation and pipe it to the host's canonical file at mode `600`:

   ```bash
   bun scripts/render-backend-env.mjs --site-url=https://test.indivisiblefairoaks.org \
     | ssh organic@macbook-omarchy-intel 'umask 077; mkdir -p ~/.config/indivisible; cat > ~/.config/indivisible/app.env'
   ```

   The host owns that file from then on. The deploy copies it into the checkout.

4. Create the local data-plane env and restore the dump. The deploy installs
   the network, web, tunnel, five data-plane and thirteen function Quadlets, then
   expects
   `~/.config/indivisible/data.env` (mode `600`) and
   `~/.config/indivisible/backups/supabase-hosted.pgcustom`. The db unit mounts
   `deploy/init-db.sql` for the Supabase roles; the deploy restores the dump
   once, when `public.content` does not exist, then applies
   `deploy/post-restore-grants.sql`. The generated JWT secret, anon key and
   service key live only in `data.env`.

5. Run the host deploy. It builds the image, pins the digest and starts the
   units:

   ```bash
   ssh organic@macbook-omarchy-intel \
     'cd ~/dev/indivisiblefairoaks && bash scripts/deploy-host.sh'
   ```

   A fresh host generates a new pgsodium root key, so the restored hosted Vault
   ciphertext cannot decrypt. The deploy stops at its Vault check with `0/6`.
   Delete and recreate the six functional secrets with `vault.create_secret`
   (see "Restored Vault and cron"), then run the deploy again.

6. Enable linger and start the units:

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

The host deploys itself. The checkout, env, Quadlets, image, health check and
public-page check all run on the machine; a workstation only sends the trigger.

The canonical env is `~/.config/indivisible/app.env`, mode `600`, outside the
checkout. To change a value, edit that file on the host and deploy again. The
script copies it into the checkout as `.env.local` for the build secret and the
runtime `EnvironmentFile`.

```bash
ssh organic@macbook-omarchy-intel \
  'cd ~/dev/indivisiblefairoaks && git fetch origin main && git checkout main && git pull --ff-only && bash scripts/deploy-host.sh'
```

`scripts/deploy-host.sh`:

1. refuses a dirty checkout; a missing env file; a file whose mode is not
   `600`; a malformed line; a CI-only switch; and a missing, empty or non-https
   required value;
2. holds a `flock` on `~/.config/indivisible/deploy.lock`, so a second deploy
   cannot interleave;
3. fetches `origin/main` and checks out that exact commit detached;
4. copies the canonical env atomically at mode `600` and installs the three
   Quadlets;
5. tags the running image `:rollback`, builds, and pins the new digest;
6. restarts both units and waits for `/api/health` to report `ok` and the commit;
7. restores the previous digest and the previous env copy, then restarts, if
   health, a restart or a page check fails;
8. checks `/`, `/news`, `/newsletters`, `/login` and the admin editor routes
   (`/admin/content`, `/admin/content/new?type=post`, `/admin/news`) on the public
   origin, retrying for 30 seconds while the tunnel reconnects. The admin routes
   may answer 307 to `/login`; a 500 from a broken editor route fails the deploy;
9. runs `scripts/check-editor-bundle.sh` against the new image and the public
   origin. It reads the `shared-block-document-editor` marker from the built
   client chunks and fetches that exact chunk, so a server route that answers 307
   while the editor asset is missing cannot pass. A failure rolls back the web
   unit and the previous image digest.

The image build replaces no host files; the old container keeps serving until
the restart. The checkout's `.env.local` is gitignored, so the clean-tree gate
does not see it, and the build secret is not stored in an image layer.

The first deploy on a fresh host has no rollback image. The script exits on the
health failure and leaves the checkout at the fetched commit; fix forward or
restore the checkout and deploy again.

When the deploy is green, warm the ICE feed once:
`gh workflow run warm-ice-feed.yml`. The workflow is dispatch-only; the first
request after a restart would otherwise pay the cold render.

## Environment

The canonical env is `~/.config/indivisible/app.env`; the deploy copies it into
the checkout's `.env.local`, which systemd reads. It is a whitelist of the
contract in `scripts/env-contract.mjs`; E2E admin credentials and developer-only
tokens are not copied. Present: the two public Supabase values, the Supabase
service key, the VAPID pair and subject, `CRON_SECRET`, and
`NEXT_PUBLIC_SITE_URL` (`https://test.indivisiblefairoaks.org`).

Absent, and their consequences:

| Missing name                          | Effect                                                   |
| ------------------------------------- | -------------------------------------------------------- |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Contact and order email is not sent.                     |
| `RESEND_WEBHOOK_SECRET`               | `/api/webhooks/resend` rejects delivery events with 400. |
| `NEXT_PUBLIC_SENTRY_DSN`              | Sentry never initialises; no events are filed.           |
| `SENTRY_AUTH_TOKEN`                   | No source-map upload during the build.                   |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`   | PostHog journey events are off.                          |

The two Supabase values now point at the local stack:
`NEXT_PUBLIC_SUPABASE_URL=https://test.indivisiblefairoaks.org/api/supabase`,
the publishable key is the locally signed anon JWT from `data.env`, and
`SUPABASE_SECRET_KEY` is the locally signed service JWT. `SUPABASE_INTERNAL_URL`
is `http://indivisible-gateway:8000` so server reads never leave the machine.
The old hosted values are kept in `app.env.hosted-backup` for a one-deploy
revert. Content and admin actions are real, not sandboxed.

## Auth email quota

When mail is enabled, magic links are sent by the local GoTrue container
through Resend SMTP; this is the only outbound call in the auth path. It is off
on this host until a mail key is supplied. The ceiling is
`GOTRUE_RATE_LIMIT_EMAIL_SENT` (30 per hour in the Quadlet) and
`GOTRUE_SMTP_MAX_FREQUENCY` (1s). A `429 over_email_send_rate_limit` with
`email rate limit exceeded` is that hourly quota, not a broken SMTP server;
the same code with `you can only request this after N seconds` is the
per-address cooldown. Change the env value in `data.env` and restart
`indivisible-auth.service` to adjust it. The login form names both cases, mirrors the server's per-address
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

## Garbage cleanup

The host deploy performs the cleanup itself, after a green switch, and scopes it
to this application only:

- removes older `localhost/indivisible-web` tags, keeping the running image,
  `:latest` and `:rollback`;
- runs `podman image prune -f` for dangling layers and
  `podman builder prune -f --filter until=72h` for old build cache;
- **never** runs `podman system prune`, `podman volume prune` or
  `podman container prune`, and never touches volumes (`indivisible-db-data`,
  `indivisible-storage-data`, `indivisible-deno-cache`) or other workloads.

Every container logs through json-file with `max-size=10m` and `max-file=3`, so
logs stay bounded between cleanups. The deploy derives the expected edge-function
count from `deploy/indivisible-fn-*.container`, so adding one function does not
leave a stale hard-coded number in the health check.

## Rollback

The Oracle images were deleted, so a rollback is a rebuild, not a tag switch.
The deploy tags the running image `:rollback` before it builds, and restores the
previous digest automatically when health fails. The first deploy on a fresh
host has no such tag. The manual path, if the script already exited:

```bash
ssh organic@macbook-omarchy-intel 'DIGEST=$(podman image inspect localhost/indivisible-web:rollback --format "{{.Digest}}")
  printf "[Container]\nImage=localhost/indivisible-web@%s\n" "$DIGEST" \
    > ~/.config/containers/systemd/indivisible-web.container.d/50-image.conf
  systemctl --user daemon-reload
  systemctl --user restart indivisible-web.service'
```

The digest drop-in is updated only after a successful build; the old container
keeps serving until the restart.

There is no hosted-platform rollback. The deployment lane and both manual
hosted workflows were removed on 2026-12-07, and the team block was never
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
- [ ] `bash scripts/deploy-host.sh` printed `DEPLOY OK` and
      `editor bundle check: served …`; `/`, `/news` and `/newsletters` answered
      200 and the three admin routes answered 307
- [ ] the archive smoke passes with the deployed SHA when run from a workstation
      checkout (`bun scripts/smoke-archive-2026.mjs --site-url=… --expect-sha=…`)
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
