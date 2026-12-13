# CI/CD ownership: what Vercel does, what we do

> **Superseded 2026-12-07.** Vercel no longer builds, serves or observes this
> app. Production is the self-hosted Podman host behind the Cloudflare tunnel
> ([self-hosted-backend.md](./ops/self-hosted-backend.md)); the `vercel-deploy`
> job in `ci.yml` and the `deploy-vercel.yml` / `ops-vercel-production.yml`
> workflows were removed in the same change. The `vercel` devDependency, the
> env write script and the REST audit client were removed on 2026-12-13, so the
> Vercel-only sections below are history. This document is retained as the
> record of the split it established, and the required-check list in §6 is still
> parsed by `scripts/check-required-checks.mjs`.

> **Status**: implemented, except branch protection (see §6).
>
> Companion to [`branch-hardening-plan.md`](./branch-hardening-plan.md), which
> covers the CRM/MFA hardening. This document is the delivery boundary.

---

## The line

> **Vercel owns compiling and shipping the Next.js app. We own deciding whether a
> commit may merge, plus everything that is not the app — schema, edge
> functions, secrets, fleet health.**

Verified: Vercel runs only `next build` (no `prebuild`, no lint step in
`package.json`), so lint and tests are irreducibly ours.

## Why this needed saying

`ci.yml`'s `build` job carried **three** roles at once, which is where the
tangling came from:

| Role | Whose | Where |
|---|---|---|
| The shipped artifact | **Vercel's** | git integration, `Vercel` commit status |
| A merge gate | nobody's — it duplicated Vercel | `needs: [lint, test]`, gated nothing (no branch protection) |
| E2E's test fixture | **ours, necessarily** | `upload next-build` → `e2e` `download-artifact` |

Separating by **purpose** rather than by tool dissolves it. Same commands,
different jobs.

---

## 1. The health check, rebuilt

Replaced the old `health-probe` job with `vercel-deploy`.

**Before:** slept a fixed 90 s, then curled a *guessed* host —
`vars.NEXT_PUBLIC_SITE_URL` with a hardcoded `test.indivisiblefairoaks.org`
fallback and an entire branch detecting that the apex 302s to Google Sites.

Four defects, all consequences of guessing:

1. the 90 s was a guess at build duration — slow builds went red, fast ones
   wasted 90 s;
2. the host was a guess, hence the fallback and the redirect branch;
3. a failure carried no attribution, so a slow Vercel build read as *our* CI
   failing;
4. it could not say which build it was probing.

**Now**, two stages:

- **Stage 1** — `GET /v7/deployments?projectId=…&sha=<this commit>`; poll
  `state` until terminal. On failure, print Vercel's own `errorCode` /
  `errorMessage`, then the raw build log, then `inspectorUrl`.
- **Stage 2** — `/api/health` on the `url` Vercel returned. 503 is a warning,
  not a failure: "deployed, database unreachable" is the useful distinction.

**Stage 2 is retained deliberately and is not substitutable.**
`src/app/api/health/route.ts` fetches `products?select=id&limit=1` from
Supabase. That is a live app→database check. **No build log can replace it** —
`READY` means the code compiled, not that the site works.

**Runtime logs are deliberately not read.** Nobody requests the app after a
deploy, so there are no runtime invocations to inspect. Logs are diagnostic
*after* something exercises the app — a debugging aid, not a gate.

### Exit codes, each failure mode distinguishable

| Exit | Meaning |
|---|---|
| 0 | `READY` + health 200 (503 → warning) |
| 1 | `ERROR`/`CANCELED`/`BLOCKED`/`DELETED` + Vercel's own words |
| 1 | no deployment for this SHA within budget |
| 1 | Vercel API unreachable — *our probe broke, not the deploy* |
| 1 | `READY` but never serves — the genuine deploy failure |

That last distinction was impossible before.

### No Vercel CLI

REST only, per `scripts/secrets-audit.mjs`: *"the CLI aborts on the runner… it
needs `vercel link` state that must not exist on a runner."* The Vercel CLI is
not installed on the fleet at all any more — it used to arrive via
`npm install -g vercel`, which was the last npm invocation in CI and the last
reason the runner host needed Node. The CLI's bin is a `#!/usr/bin/env node`
script, so it could not have run here even if it were installed.
`VERCEL_TOKEN` / `VERCEL_PROJECT_ID` / `VERCEL_ORG_ID` are already declared
(`scripts/ci-env.mjs:55-64`).

New shared client: **`scripts/vercel-api.mjs`**, so every Vercel read in the
repository shares one explanation of why the CLI is not an option.

> Endpoint shapes verified against Vercel's `list-deployments` reference rather
> than from recall — which mattered: the working assumption was `/v6` and
> `meta-githubCommitSha`; it is `/v7` and `sha`. `errorCode`/`errorMessage` ride
> on the deployment object, which is a better error source than fetching build
> events.

---

## 2. Pre-merge migration gate — trusted `schema-check`

**`supabase.yml`'s `migrate` cannot be a required check.** It triggers on push
to `main` **with a `supabase/**` path filter**, so on a pull request it does not
run at all. A required check that never reports blocks every PR that does not
touch that path — enabling it would wedge the repository.

**And `deploy`/`migrate` running in parallel is deliberate**, not an oversight
(`supabase.yml:203-206`): *"function delivery must be verified even when
migration push is blocked… Each job reports its own signal."* Not changed.

So the gate is **`schema-check-trusted.yml`**, split by what each half can
answer:

- **`Schema checks (PR, trusted)`** — `pull_request_target`, **no credential**.
  Runs on **every** pull request, including forks, **no path filter** — the only
  property a required check needs. It executes **base-branch copies** of the
  migration checks; only the merge tree's migration directory is checked out,
  and it is copied into the trusted checkout as data. No PR code is executed.
  The token-free checks that need PR source also stay in `ci.yml` as `Schema
  checks (PR)`;
- **`Migration History`** — the hosted half, and the only job holding the
  read-only token. It is triggered by the `Supabase` workflow completing
  **successfully on `main`** (`workflow_run`, at the commit that run migrated),
  **not by `push`**. That is what makes the gate deterministic: it can no
  longer read the catalogue while another change is mid-apply, and it no longer
  runs at all before this commit's migrations are applied;
- **read-only**: compares repository migration filenames against
  `supabase_migrations.schema_migrations` on the hosted project, over the
  Management API that `scripts/apply-migrations.mjs` already proves works on
  this fleet. No CLI, no database connection, no writes;
- **no tokenless skip**: a fork PR gets the repository secrets through
  `pull_request_target`, and a missing token is a configuration failure. The
  old `ci.yml` job skipped its hosted steps on a tokenless fork PR and still
  reported green `Migration History`; that check no longer exists;
- **no `bun install`** — two stdlib imports. Installing the whole tree would
  make this the slowest gate on the fleet, the opposite of what a pre-merge
  check should cost;
- **token-free checks still run after a hosted failure** — the migration
  immutability and SQL checks use `if: always() && steps.copy_migrations.outcome == 'success'`,
  so a failed history or hygiene check cannot hide their result, while a failed
  or partial migration copy cannot run them against stale data. The job still
  fails if either side fails.

### The public-repository policy that lets this job start

GitHub enforced a default Actions event policy on 2 December 2026: in a public
repository that has no applicable policy, a `pull_request_target` run ends as
`startup_failure` before any job exists. The signature is easy to misread —
the run has zero jobs, no check-run annotation and no logs, and `gh run view`
says it "likely failed because of a workflow file issue". The message is only
on the run page. Before this policy existed, every PR run of this workflow
from 8 December 2026 onward failed that way; the YAML was fine.

The repository therefore has one scoped event policy, **"Allow trusted schema
workflow triggers"**. It targets `.github/workflows/schema-check-trusted.yml`
and allows exactly the two events the workflow uses: `pull_request_target`
and `workflow_run` (the hosted half). Recreate it in **Settings → Actions →
Policies**, or with the REST API and a token that has repository
Administration write:

```bash
gh api -X POST -H "X-GitHub-Api-Version: 2026-03-10" \
  repos/OWNER/REPO/actions/policies --input policy.json
```

```json
{
  "name": "Allow trusted schema workflow triggers",
  "enforcement": "active",
  "conditions": {
    "workflow_path": {
      "include": [".github/workflows/schema-check-trusted.yml"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "restrict_action_events",
      "parameters": {
        "allowed_events": ["pull_request_target", "workflow_run"]
      }
    }
  ]
}
```

The policy is an allowlist for that one file, not a repository-wide grant: no
other workflow can receive `pull_request_target` from it, and a new trigger
added to this workflow is blocked until the policy is updated in the same
change. `workflow_run` must stay in the list or the hosted half stops starting.
This is repository configuration, so it does not appear in a diff; the body
above is the reviewable source of truth.

Catches: an applied version with no local file, a new migration numbered
*below* the highest applied version (non-monotonic ordering, which `db push`
reports as an opaque version error), duplicate versions, malformed filenames,
and empty files. The trusted copy also runs the immutability comparison against
the base tree and the static destructive-SQL check against the merged set.

### What it does not catch — stated in the script header too

- **SQL that is wrong.** Nothing executes a statement.
- **The app/schema race.** App and migrations ship in one commit, so no CI check
  can separate "app deployed, schema behind". That remains merge-order
  discipline (`branch-hardening-plan.md` §0.7).

A green result means "history is coherent", not "this migration is safe".

---

## 3. Two builds: the shipping gate and E2E's fixture

`ci.yml` now has **`Production build`** (`build`), which compiles the normal
production artifact on every push and PR to the enforced branches. It is a
required check, because a green gate has to prove the artifact a deploy serves
compiles before merge. It uses the normal build flags; Vercel's own build is
still the deployment path and is observed separately.

`ci.yml`'s `build-e2e` header still says in capitals: **do not add this to
branch protection.** The `build-e2e-build` / `build-e2e-test` pair exists so
`e2e` has an artifact, and it is the most memory-hungry path in the pipeline —
the one the container's 1024 MiB ceiling kills first. On the critical path of
every PR it would be the least reliable job there. It is not the same build as
`Production build`: it sets `NEXT_E2E_BUILD` and its local fixtures.

**It is not redundant with Vercel's build.** E2E compiles with the e2e flags that
make sending impossible (`isE2EMode()` requires `NEXT_E2E_BUILD` **and**
`CONTACT_SUBMISSION_TEST_MODE`). A Vercel preview is production-mode, so
pointing E2E at one would send real broadcasts and real email to real
constituents. `AGENTS.md` already documents that hazard.

---

## 4. Runner Health alerting

`runner-health.yml` remains self-hosted because it probes the fleet itself;
every delivery workflow, including `walle-refresh.yml`, now runs on
GitHub-hosted runners. See [`docs/ci-runners.md`](./ci-runners.md).
`runner-health.yml` already treats "queued" as the signal, so the fix here is
**reach**, not relocation.

A red workflow is not an alert. Nobody opens the Actions tab to confirm a
30-minute cron is still red, which is what happened on 2026-10-05: the container
went offline, the next scheduled run queued behind it, and nothing said so until
a CI run was expected and did not arrive.

Added two steps to `check-runners`, gated on `api_ok == 'true'` so a failed read
never masquerades as an outage:

- **raise/update** — one long-lived issue, commented on per 30-minute tick
  rather than opened fresh, so a night-long outage is a readable timeline and
  not dozens of duplicates;
- **resolve** — closes it only when every expected slot is verified
  (registered or forced) and every registered runner reports `online`. A slot
  that is neither registered nor forced keeps the issue open and fails
  discovery; `allow_unverified_slots=true` is the explicit partial-check escape
  hatch and does not make the slot healthy.

Needs `issues: write`, scoped to that workflow.

### Measured probe layer (2026-11-29)

The API check is no longer allowed to degrade to a warning. The workflow now
treats an unreadable runner list, zero registered pool runners, an offline pool
runner, or a pool runner without exactly one `pool-*` label as a hard failure.
For every online registered pool runner, a matrix job is scheduled **on that
runner's pool label** and probes its private `ghrunner-health` sidecar at
`http://ghrunner-health:9100`. The sidecar is a rootless container on the
`ghrunner-pool` network, fed by a host timer running
`fleet-pool --host-health`; it is published to host loopback only, so the
ops path is `ssh <host> curl http://127.0.0.1:9100`, not a tailnet or public
port. Each probe checks HTTP 200, `healthy: true`, freshness, and that the
reported slot matches the runner label. The sidecar returns 503 when the
status is missing, malformed, or older than 180 seconds. Discovery uses the
pool host publisher's existing `GH_TOKEN`; CI does not need a separate runner
admin PAT, and the workflow waits for its own newly registered runner to appear
before trusting the registry.

A registered runner that is already busy is rejected at discovery with a
named error rather than queued behind work. That is deliberate: GitHub starts a
job's `timeout-minutes` only after a runner picks it up, so a probe queued
behind busy work has no bounded timeout. No probe job is created for a busy
runner.

### Residual limitation — deliberate, and not papered over

This fires only when the workflow **runs**. If the offline runner is the one
that would execute the probe, the job queues and no issue is opened. That case
is **unobservable from inside this repository**. The delivery path moving to
GitHub-hosted runners does not change it: closing it needs an external uptime
monitor against the runner host, not a workflow change.

---

## 5. Vestigial `mainDeploy` trigger removed

`branches: [main, mainDeploy]` appeared in `ci.yml` (push **and** pull_request)
and `supabase.yml`. No such remote branch exists, so it could never match — a
trigger that silently did nothing while implying a second delivery path.

---

## 6. Not done: branch protection

`main` is **not protected** (verified: `Branch not protected`). Nothing gates
merges today, which is why a chronically-red pipeline survived weeks.

Enabling it last is an ordering constraint, not a preference: protection must
not go on before the gates it depends on are green, or it blocks your own
merges.

The trigger is no longer fleet health. The self-hosted fleet has zero
registered runners and every delivery job is GitHub-hosted (see
`docs/ci-runners.md`), so the condition that can actually be met is the
required checks green on a `main` run. Every PR targeting `main` now forces
the full gate, so a docs-only PR still produces every required check instead
of skipping one and blocking its own merge.

### When those checks are green on `main`, enable with exactly:

- `Lint & Types` (`ci.yml` → `lint`)
- `Dependency vulnerabilities` (`ci.yml` → `security`)
- `Tests & Coverage` (`ci.yml` → `test`)
- `Production build` (`ci.yml` → `build`)
- `Schema checks (PR)` (`ci.yml` → `schema-pr-checks`)
- `Schema checks (PR, trusted)` (`schema-check-trusted.yml` → `schema-pr`)

**Not** `Build + E2E` — see §3. **Not** `Migration History` — it is a
`workflow_run` after a successful `Supabase` run on `main`, so a PR cannot
produce it; it remains the post-merge history check.

`Dependency vulnerabilities` is listed by name because it left `lint` in
`6563e114`. It consults a live advisory database, so it can red a run with no
code change, and while it was a step inside `Lint & Types` that red also
skipped the build and every e2e shard. A required check is required by its own
name, so requiring `Lint & Types` alone would leave the advisory gate
non-blocking — a control that reports success while measuring nothing.

### Why `Migration History` is not a PR required check

`Migration History` is a `workflow_run` on a **successful** `Supabase` run on
`main`, so it cannot report on a PR; the PR-blocking half is `Schema checks
(PR, trusted)`. Every failure of that post-merge run leaves it unrun — absent,
not failed. Two of those failures were not delivery defects and could not be
fixed from the repository:

- **Stale generated types.** The comparison is against the live schema, and a
  runner cannot push the fix. The `types` job now writes the freshly generated
  file to `$RUNNER_TEMP` and uploads it as `supabase-types-generated` when the
  check fails, so remediation is `gh run download` and one commit — no
  Management API token. There is no token-free alternative to adopt:
  `supabase gen types --local` needs a local Supabase stack, and no job here
  runs one (`Schema checks (PR)` is static-only), while generating from the
  migration set would stop comparing against the live schema, which is the
  thing the check exists to compare.
- **ICE pipeline freshness.** `Install ICE scan schedule` now runs the health
  check with `--install-only`: the Vault secrets and pg_cron rows it writes
  must be present and active, but a crawl that has not succeeded is reported
  with the owner action instead of failing the job. Freshness still fails hard
  in `ice-scan-watchdog.yml` every 20 minutes, which also owns the alert rows
  and the outage issue. The gate had to move rather than disappear: freshness
  depends on production answering the scheduled HTTP call, so a blocked
  deployment (Vercel 402 `DEPLOYMENT_DISABLED`) made the delivery workflow red
  for an outage it cannot fix — and a required check that can never pass is not
  a gate.

---

## 7. What we must not do

- Treat `Production build` as a deploy. It compiles the shipping artifact as
  a merge gate; Vercel still builds and deploys its own copy. Do not add a
  Vercel deploy step to CI.
- Poll or wait for Vercel's deploy from a job that gates anything.
- Deploy via the Vercel CLI. Removed once already, for duplicate previews,
  doubled upload consumption and free-tier rate limiting — the `vercel-deploy`
  job in `ci.yml` still records that reasoning.
- Put e2e or test flags in any Vercel environment.
- Gate merges on Vercel commit statuses — not ours, and Vercel builds previews
  for forks too.

---

## 8. Resulting shape

```
PR          →  ci.yml         [ours]  lint · typecheck · unit+coverage   ← REQUIRED
                              →  security   advisory ratchet             ← REQUIRED
                              →  production build                        ← REQUIRED
                              →  schema-pr-checks (token-free)           ← REQUIRED
           →  schema-check-trusted.yml [ours]  Schema checks (PR, trusted) ← REQUIRED
           →  build-e2e                              ← fixture, not a gate

merge main  →  Vercel         [theirs] compile + deploy                   ← untouched
           →  supabase.yml   [ours]  edge fns · migrate · verify
           →  schema-check-trusted.yml  Migration History  ← post-merge, not required

schedule    →  ops [ours]  secret-audit · walle         ← GitHub-hosted, non-gating
           →  runner-health (+issue)                    ← self-hosted, fleet-only
```

---

## 9. Known gaps

1. **The app/schema race** is unaddressed by design — merge-order discipline
   until it actually bites. Closing it properly means applying migrations on the
   PR, which lets unreviewed schema reach production before merge. That is a
   policy change and was not made.
2. **Runner outages that take the watching runner with them** are still
   invisible from inside the repo (§4). Needs an external uptime monitor.
3. **Neither runner was healthy while this was written** (2026-10:
   `personal-organicnz` failed `_PipelineMapping` permissions;
   `indivisiblefairoaks-runner-1` offline), so the plan's first state was
   unexercised in CI. The move to hosted runners settled it: every *delivery*
   job runs on GitHub-hosted capacity (`Runner Health` stays self-hosted by
   design), the type check is `tsrs`, and a `main` run executes 5,482 unit
   tests plus four e2e shards.