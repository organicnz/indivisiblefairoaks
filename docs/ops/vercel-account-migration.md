# Moving the project to another Vercel account

> **Status (2026-12-07): historical.** `test.indivisiblefairoaks.org` serves
> from the owner's backend through a dedicated Cloudflare Tunnel
> ([`self-hosted-backend.md`](./self-hosted-backend.md)). Vercel no longer
> builds or serves the app, and the pieces this runbook drives were removed:
> `vercel.json`, `scripts/vercel-target-preflight.mjs`, the `deploy-vercel.yml`
> and `ops-vercel-production.yml` workflows, and the `vercel-deploy` CI job.
> The `vercel` devDependency, the env contract's Vercel naming, the env write
> script, the REST audit client and the `VERCEL_*` credentials were removed on
> 2026-12-13.
> The commands below are kept as a record and no longer run.

**The code does not need to change.** The Vercel project and team are read from
repository variables (`vars.VERCEL_PROJECT_ID`, `vars.VERCEL_ORG_ID`), the
credential is `secrets.VERCEL_TOKEN`, and `.vercel/project.json` is a gitignored
per-machine link. Moving to a project you own is a configuration cutover:
project, environment, domain, three GitHub values.

**A new account is not a way around a fair-use block.** Vercel blocked team
`organicnz2222` for exceeding its fair-use limits (see
[`vercel-deployment-blocked.md`](./vercel-deployment-blocked.md)). Creating a
replacement account or team to keep deploying is likely to be treated as
circumvention — Vercel can link the accounts and block the new one too. Use the
sanctioned route first: upgrade the team, or open Vercel's fair-use support
case at <http://vercel.link/fair-use>. Migrate only when the target is a
genuinely separate team you already own for this organization, and clear the
move with Vercel support when the block is the reason.

A new team also does not change the usage profile that triggered the block. If
the same build and deployment volume continues, expect the same limit.

Moving off Vercel entirely is a different project: ISR, image optimization,
Edge middleware and the Bun runtime all have to be reproduced. This document
only moves the project between Vercel accounts.

## What moves, and what does not

| Surface | Where it lives | Changes? |
|---|---|---|
| Application code | this repository | no |
| Build settings | `vercel.json` (`bunVersion`, cache-free build command) | no — the project reads them |
| Project and team IDs | GitHub repository **variables** | yes |
| Deploy credential | GitHub **secret** `VERCEL_TOKEN` | yes |
| Environment values | the Vercel project | re-created |
| `test.indivisiblefairoaks.org` | Cloudflare DNS + Vercel domain | re-pointed |
| Local project link | `.vercel/project.json` (gitignored) | re-linked |
| Supabase redirects, Stripe/Resend webhooks, cron URL | external dashboards | only if the host changes |

Two facts make the domain step concrete:

- `test.indivisiblefairoaks.org` is a **CNAME** in Cloudflare pointing at
  `e95178ae6acfb942.vercel-dns-017.com`, a per-project Vercel target. The new
  project gets its own target, so the CNAME has to be edited.
- The apex `indivisiblefairoaks.org` is served by Google Sites, and its
  nameservers are Cloudflare. The apex is **not** part of this migration.

The normal deploy path is Vercel's git integration: a push to `main` builds and
promotes. CI only verifies the result, so nothing in CI needs a code change.

## Prerequisites (owner)

- Owner or member with deploy rights on the target Vercel account/team.
- Admin on the GitHub repository (repository variables and secrets).
- Edit access to the `indivisiblefairoaks.org` zone in Cloudflare.
- A clean checkout of `main` with `.env.local` present (it is gitignored).
- The current state recorded, so a rollback is possible:

```bash
git fetch origin
git rev-parse origin/main
gh variable list | grep VERCEL
gh secret list | grep VERCEL
dig +short test.indivisiblefairoaks.org CNAME
```

Write the CNAME target down. It is the rollback value.

## 1. Create the target project

In the target team: **Add New → Project → Import Git Repository →
`organicnz/indivisiblefairoaks`**.

- Framework preset: **Next.js**.
- Root directory: the repository root (leave it empty).
- Do **not** set a build or install command. `vercel.json` owns them:
  `rm -rf .next/cache && bun run build` and Bun `1.4.x`. The cache-free build is
  deliberate — a poisoned Turbopack cache can survive a normal redeploy.
- Do not deploy yet; the environment comes first.

If the repository is not visible to the new account, install the Vercel GitHub
App for that account and grant it this repository.

## 2. Preflight the target

Target credentials are deliberately named differently from the current ones:
Bun loads `.env.local`, which already holds `VERCEL_TOKEN`, and reusing that name
would silently check the blocked project. Export the target values in the shell
only — never add them to `.env.local`.

```bash
export VERCEL_TARGET_TOKEN=…          # target account token
export VERCEL_TARGET_PROJECT_ID=prj_… # Settings → General → Project ID
export VERCEL_TARGET_ORG_ID=team_…    # Team Settings → Team ID

bun scripts/vercel-target-preflight.mjs \
  --domain=test.indivisiblefairoaks.org
```

The check is **read-only** and prints no secret values. It verifies:

- the token can read the project, and the project belongs to
  `VERCEL_TARGET_ORG_ID`;
- the project is connected to `organicnz/indivisiblefairoaks`, builds from the
  repository root, and does not override the build command from `vercel.json`;
- every required name in `scripts/vercel-env.mjs` exists **for the production
  target**, required secrets are stored as sensitive values, no
  `NEXT_PUBLIC_*` value is stored as a secret, and no CI-only name is set;
- `NEXT_PUBLIC_SITE_URL` names the cutover host;
- the domain is attached and verified.

Exit codes: `0` ready, `1` readable but not ready, `2` credentials or scope
could not be read.

## 3. Copy the environment

Link this checkout to the target. This rewrites `.vercel/project.json`, which is
gitignored and must never be committed.

```bash
# The CLI reads VERCEL_TOKEN from the shell before .env.local, which still has
# the old token. Export the target's first: `vercel link` needs it to see the
# new team.
export VERCEL_TOKEN=…

bun node_modules/vercel/dist/vc.js link --yes --project <target-project>

bun run vercel:env:sync                        # dry run: names and lengths only
bun run vercel:env:sync --apply --target=production,preview
unset VERCEL_TOKEN
```

The sync writes values that exist in `.env.local`; it never prints them. Names
it cannot source have to be pasted into the Vercel dashboard. Two values need
care:

- **`NEXT_PUBLIC_SITE_URL`** must be `https://test.indivisiblefairoaks.org`.
  It drives every canonical URL, `og:url`, the sitemap and robots. A non-apex
  value makes the build emit `noindex, nofollow` — correct for the test host,
  wrong if this is meant to become production.
- **`CRON_SECRET`** must equal the value in Supabase Vault; the `pg_cron` job
  sends it to `/api/ice-rapid/notify`. Copy the existing value rather than
  generating a new one, or reseed Vault in the same change.

`SENTRY_AUTH_TOKEN` is required by the contract because the Sentry plugin
uploads source maps during the Vercel build; the preflight fails without it. If
it is not in `.env.local`, paste it into the project.

Then re-run the preflight. It should report every name present; sensitive
values remain unreadable by design.

## 4. First deploy

Deploy the exact commit that is on `main`, without the build cache:

```bash
git status --porcelain        # expect no output
git rev-parse HEAD            # must equal origin/main
bun node_modules/vercel/dist/vc.js deploy --prod --force
```

`--force` skips Vercel's build cache. The command prints the deployment URL;
open it and check that the build used Bun `1.4.x` and that `/api/health`
answers. Do not attach the production host until this deployment is healthy.

## 5. Move the domain and DNS

1. In the **old** project: Settings → Domains → remove
   `test.indivisiblefairoaks.org`. This releases the name; it does not delete
   deployments or data.
2. In the **new** project: Settings → Domains → add
   `test.indivisiblefairoaks.org`. Vercel shows the new CNAME target.
3. In Cloudflare → DNS → the `test` CNAME: replace the old target with the new
   one. Set it to **DNS only** (grey cloud), not proxied — Vercel terminates TLS
   and verifies the record.
4. Verify:

```bash
dig +short test.indivisiblefairoaks.org CNAME   # the new target
curl -sSI https://test.indivisiblefairoaks.org/ | grep -iE '^HTTP/|^x-vercel-error:'
```

Expect `200` and no `x-vercel-error` header. Certificate issuance can take a
minute after DNS changes.

If Vercel refuses to add the domain because it is still claimed elsewhere, it
offers a `_vercel` TXT verification record; complete that, then retry. Do not
delete the old project to free the name — releasing the domain is enough.

## 6. Cut over GitHub

```bash
gh variable set VERCEL_PROJECT_ID --body prj_…
gh variable set VERCEL_ORG_ID --body team_…
gh secret set VERCEL_TOKEN            # paste the target token at the prompt
```

`gh secret set` without `--body` prompts, so the token does not land in shell
history. Then deploy through the repository's own path:

```bash
gh workflow run deploy-vercel.yml -f sha="$(git rev-parse origin/main)"
gh run watch
```

The workflow builds the requested commit with `--force` and no cache, asserts
the live commit, and runs the archive smoke. If the `Vercel Deployment` job in
`CI` was failing before, it should now find a deployment for the pushed SHA.

## 7. Verify

```bash
curl -sSI https://test.indivisiblefairoaks.org/ | grep -iE '^HTTP/|^x-vercel-error:'

bun scripts/smoke-archive-2026.mjs \
  --site-url=https://test.indivisiblefairoaks.org \
  --expect-sha="$(git rev-parse origin/main)"
```

Expect `200`, no `x-vercel-error`, and `Archive smoke check passed.` Then check
that `/api/health` names the same commit and that an admin write (for example a
FAQ edit) is visible after the next read — the cache-tag contract is what makes
that true.

## 8. External surfaces — only if the host changes

Keeping `test.indivisiblefairoaks.org` means none of these change. Moving to a
new host means all of them are part of the cutover:

| Surface | What to update |
|---|---|
| Supabase Auth | Authentication → URL Configuration: Site URL and redirect allow-list. These have drifted before; verify them, do not assume. |
| Stripe | The webhook endpoint URL in the Stripe dashboard. |
| Resend | The webhook endpoint URL for delivery events. |
| `pg_cron` → `/api/ice-rapid/notify` | The URL and key in Supabase Vault; reseed with `scripts/seed-ice-alert-cron.mjs`. |
| `NEXT_PUBLIC_SITE_URL` | The new origin, in the Vercel project. |
| Search engines | A host change is a new origin: keep the old host redirecting rather than serving two copies. |

## 9. Rollback

- Re-set the three GitHub values to the old project (`gh variable set` /
  `gh secret set`).
- Re-point the `test` CNAME at the target recorded in Prerequisites.
- Re-link this checkout to the old project with `vercel link`.
- Redeploy the old project if its team is unblocked. If it is still blocked,
  rollback of the host will not restore service; leave the new project serving
  and fix forward.

## Checklist

- [ ] Fair-use block cleared, or the target team is genuinely separate and the
      move is agreed with Vercel support.
- [ ] Target project imported from `organicnz/indivisiblefairoaks`, Next.js,
      repository root, no build/install overrides.
- [ ] `bun scripts/vercel-target-preflight.mjs --domain=…` exits `0`.
- [ ] Environment copied for production and preview; `NEXT_PUBLIC_SITE_URL` is
      the cutover host; `CRON_SECRET` matches Vault; CI-only names absent.
- [ ] First deploy at `origin/main` is healthy, built with Bun `1.4.x`.
- [ ] Domain released from the old project, added to the new one, Cloudflare
      CNAME updated to the new target, DNS-only.
- [ ] GitHub variables and `VERCEL_TOKEN` point at the target.
- [ ] `deploy-vercel.yml` succeeds for `origin/main`; archive smoke passes with
      the expected SHA; `/api/health` names it.
- [ ] Old CNAME target and old IDs recorded for rollback.

## Related

- [`vercel-deployment-blocked.md`](./vercel-deployment-blocked.md) — the
  current block, its evidence and the sanctioned recovery path.
- `scripts/vercel-env.mjs` — the environment contract.
- `scripts/sync-vercel-env.mjs` — writes the contract from `.env.local`.
- `scripts/vercel-target-preflight.mjs` — this runbook's read-only check.
- `docs/ci-secrets.md` — where each credential lives.
