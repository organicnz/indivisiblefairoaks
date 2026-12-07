# Vercel deployment blocked (`DEPLOYMENT_DISABLED`)

> **Historical (2026-12-07).** Vercel no longer builds or serves this app: the
> `Vercel Deployment` job, both manual Vercel workflows and `vercel.json` were
> removed, and production is the self-hosted Podman host
> ([`self-hosted-backend.md`](./self-hosted-backend.md)). The 402 described below
> cannot occur for this repository any more; the document is kept as the record.
> To prove recovery, use the host check in `Confirm recovery` below.

This runbook covers the case where the post-deploy smoke check reaches Vercel
but never reaches the application, because Vercel has disabled the deployment
at the account/team level. It is **not** a code failure and must not be handled
by skipping, muting or weakening a check.

> **Current status (2026-12-02):** `test.indivisiblefairoaks.org` now serves the
> application from the owner's backend instance through a dedicated Cloudflare
> Tunnel. The 402 below describes the Vercel deployment and no longer applies to
> that host. The apex and `www` still 302 to Google Sites. The Vercel team block
> itself is unresolved. See
> [`self-hosted-backend.md`](./self-hosted-backend.md).

## What the failure looks like

Observed live on 2026-11-29 against the `organicnz2222` Vercel team's test
deployment:

```text
$ curl -sSI https://test.indivisiblefairoaks.org/
HTTP/2 402
x-vercel-error: DEPLOYMENT_DISABLED
content-type: text/plain; charset=utf-8

$ curl -sS https://test.indivisiblefairoaks.org/
Payment required

DEPLOYMENT_DISABLED
```

Creating a deployment returns the same team-level block independently of the
host. `POST /v13/deployments` returns HTTP 402 with:

```json
{"error":{"code":"resource_creation_blocked","message":"Your Team exceeded our fair use limits and has been blocked.","link":"http://vercel.link/fair-use","action":"Learn More"}}
```

The CI job `Vercel Deployment` reaches the
`Detect the Vercel account block` step and exits with code **2**, with a step
summary and an annotation titled:

```text
Vercel deployment blocked — DEPLOYMENT_DISABLED
```

The preflight runs before `Confirm the deployment` because that verifier probes
`/api/health` and would otherwise fail first with a generic `HTTP 402` and skip
the smoke step. It uses the same classifier and exits 0 for every non-block
response, so it adds no gate on the normal path.

On failure the job also prints the runner's actual `$GITHUB_STEP_SUMMARY` into
the job log, so the owner-action block is auditable without a signed-in
repository session. The print happens **inside the failing step**, before it
re-exits with the script's status: GitHub gives every step its own summary
file, so a later step cannot read the one the failed step wrote. The workflow
also passes that path to the script explicitly, so the summary write does not
depend on how the Bun process sees the runner's environment.

The same job with a wrong/stale SHA exits **1** and says
`Refusing to smoke a different build.` A bare 402 without the marker also
exits **1**. Only the marker is treated as an owner-action block, so an
application-level payment error cannot be excused as an account issue.

## Blast radius (at the time of the incident)

The apex is not this deployment. Historical output from 2026-11-29, before the
2026-12-02 tunnel cutover:

```text
https://indivisiblefairoaks.org/     302 → https://sites.google.com/indivisiblefairoaks.org/indivisiblefairoaks (200)
https://www.indivisiblefairoaks.org/ 302 → same Google Sites page (200)
https://test.indivisiblefairoaks.org/ 402 DEPLOYMENT_DISABLED
```

At the time, the affected surface was the Vercel-hosted test deployment and the
CI delivery check that verifies it. Since the 2026-12-02 cutover, `test` is
served by the backend tunnel and is no longer behind that 402; the apex
remained reachable through Google Sites throughout. The Vercel team block
itself is still unresolved.

## Source-crawl symptom (historical)

At the time of the incident, the approved-source crawl ran on this deployment.
pg_cron's
`ice-source-crawl` job reports **succeeded** because `net.http_post` only
enqueues the request; the blocked host returns 402 before the Next route runs.
The visible ledger is therefore:

- `ice_crawl_ticks` has no new attempt (not a run of `failed` ticks);
- `ice_crawl_health.last_source_crawl_attempt_at` stays at the last real tick;
- the watchdog reports `source crawl has not succeeded for …` and, since the
  2026-11-30 hardening, `source crawl has recorded no tick since …; the
  scheduled HTTP call is not reaching the crawler`. It also records the
  durable `crawl-dispatch-failed` alert in `ice_operational_alerts`, so the
  missing call is visible through `/api/health` and the alert surface without a
  human running the diagnostic.

That is the correct diagnosis, not a crawler defect: a deployment that never
reaches the route cannot write a tick. Do not weaken the freshness window or
insert a synthetic tick to clear it. The hardening retries transient source
fetches and writes a failed tick when the route does run and fails, but that
owner action applies only to the Vercel path. The 2026-12-02 tunnel cutover
restored the crawl from the backend: `/api/health` now reports `crawl: ok`, a
fresh source, and no alerts. This section is kept for the blocked-Vercel
diagnosis.

## Cause

Vercel has applied a fair-use block to the `organicnz2222` Vercel team. The
`resource_creation_blocked` code and "Your Team exceeded our fair use limits
and has been blocked" message are Vercel's fair-use response; this is not a
billing cap. The host shows `DEPLOYMENT_DISABLED` because no deployment for the
blocked team can be served.

The two names are different, and both matter:

- `organicnz` is the GitHub repository owner.
- `organicnz2222` is the Vercel team that owns the project and the test domain.

The block lives in the Vercel account, not in this repository. No code change,
redeploy of this repository, or CI change can clear it. Only the Vercel team
owner can resolve it.

- <https://vercel.com/docs/errors/deployment_disabled>
- <http://vercel.link/fair-use>

## Moving to a different Vercel account

A project move is a configuration cutover, not a code change — see
[`vercel-account-migration.md`](./vercel-account-migration.md). It does **not**
lift this block: creating a new account to keep deploying around a fair-use
enforcement is likely to be treated as circumvention and can be blocked as
well. Treat migration as an option only when the target is a genuinely
separate team you already own, and clear it with Vercel support when the block
is the reason.

## Owner action (Vercel path only)

This applies only if `test` is moved back to Vercel. The live test host is now
served by the backend tunnel; see
[`self-hosted-backend.md`](./self-hosted-backend.md).

Only an owner of Vercel team `organicnz2222` can resolve this. The authenticated
deploy credential is already a team owner, so this is not a permission problem.

1. Open the Vercel dashboard for Vercel team `organicnz2222` — not the GitHub
   org `organicnz`.
2. Resolve the fair-use block: upgrade team `organicnz2222` to Pro, or use
   Vercel's fair-use support route at <http://vercel.link/fair-use>.
3. Redeploy `main` after Vercel lifts the block.

Do not disable the smoke check, mark it `continue-on-error`, or change the
expected SHA to make the job green. That would hide both an unavailable deploy
and any real regression behind it.

## Confirm recovery

These checks prove the host and the tunnel. The `Vercel Deployment` job they
used to name no longer exists. Run them from the repository root:

```bash
curl -sSI https://test.indivisiblefairoaks.org/ | grep -iE '^HTTP/|^x-vercel-error:'
# Expect HTTP 200 and no x-vercel-error header.

bun scripts/smoke-archive-2026.mjs \
  --site-url=https://test.indivisiblefairoaks.org \
  --expect-sha="$(git rev-parse origin/main)"
# Expect exit 0 and "Archive smoke check passed."
```

The `--expect-sha` run is the recovery proof: the host answers with the commit
under test, or it does not.

If the host serves **200 with the wrong SHA**, the account block has cleared
but the deploy is stale or broken: that is a code/deployment failure (exit 1),
not an account block. Check the Vercel deployment and the
`test.indivisiblefairoaks.org` alias.

If the host serves **402 without `DEPLOYMENT_DISABLED`**, treat it as an
ordinary application/deployment failure (exit 1); inspect the response and the
application before assuming an account block.

## Where the classification lives

- `scripts/smoke-archive-2026.mjs`
  - `isVercelDeploymentBlock()` — exact `x-vercel-error: DEPLOYMENT_DISABLED`
    marker on any status, or a 402 whose body carries the marker.
  - `classifyDeploymentProbe()` — `ready` / `wrong-commit` /
    `vercel-account-blocked` / `unavailable`.
  - `--block-only` — the pre-verifier check used by CI: one `/api/health`
    probe, exit 2 on the block marker, exit 0 otherwise.
  - `reportVercelDeploymentBlock()` — writes the step summary and annotation,
    names Vercel team `organicnz2222`, and links this runbook.
  - exit code **2** for the account block; the summary and annotation carry the
    owner action and this runbook path.
- `scripts/__tests__/smoke-archive-2026.test.mjs` — no-network tests for the
  correct SHA, the wrong SHA, the 402/header block, the 402/body block, a 5xx
  with the header, a bare 402, and the summary/annotation contents.
