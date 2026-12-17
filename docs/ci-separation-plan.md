# CI/CD ownership and required checks

> **Superseded 2026-12-07.** The hosted deploy lane was removed; production is
> the self-hosted Podman host behind the Cloudflare tunnel
> ([self-hosted-backend.md](./ops/self-hosted-backend.md)). The last hosted
> dependency and store were removed on 2026-12-13. This document is retained
> because §6 names the required checks, and
> `scripts/check-required-checks.mjs` parses that list.

## The line

**CI decides whether a commit may merge. The host decides what serves traffic.**
The two are separate on purpose: a merge gate that also ships is a gate nobody
can reason about, and a deploy that also gates merges couples a slow build to
every pull request.

`ci.yml` runs lint, types, unit + coverage, the production build and the e2e
shards. `supabase.yml` runs on schema changes. Neither deploys. The deploy is
the self-hosted runbook, run by an operator.

## Why this needed saying

`ci.yml`'s `build` job once carried three roles at once: the shipped artifact,
a merge gate, and the e2e fixture. Separating by **purpose** rather than by
tool dissolved the tangle. Same commands, different jobs:

| Role | Owner | Where |
|---|---|---|
| The shipped artifact | the host | `Containerfile`, the deploy runbook |
| A merge gate | CI | `needs: [lint, test]`, the required checks below |
| E2E's test fixture | CI | `upload next-build` → `e2e` `download-artifact` |

## 6. Branch protection

`main` is **not protected** (verified: `Branch not protected`). Nothing gates
merges today, which is why a chronically-red pipeline survived weeks.

Enabling it last is an ordering constraint, not a preference: protection must
not go on before the gates it depends on are green, or it blocks your own
merges.

The trigger is no longer fleet health. Delivery runs on the self-hosted
ghrunner pool (see `docs/ci-runners.md`); pool runners are ephemeral, so an
empty registered-runner list between jobs is normal rather than a reason to
wait. The condition that can be met is the required checks green on a `main`
run. Every PR targeting `main` now forces the full gate, so a docs-only PR
still produces every required check instead of skipping one and blocking its
own merge.

### When those checks are green on `main`, enable with exactly:

- `Lint & Types` (`ci.yml` → `lint`)
- `Dependency vulnerabilities` (`ci.yml` → `security`)
- `Tests & Coverage` (`ci.yml` → `test`)
- `Production build` (`ci.yml` → `build`)
- `Schema checks (PR)` (`ci.yml` → `schema-pr-checks`)
- `Schema checks (PR, trusted)` (`schema-check-trusted.yml` → `schema-pr`)

**Not** `Build + E2E` — it is the aggregate of the e2e shards and the build,
and requiring both it and its parts doubles the wait. **Not** `Migration
History` — it is a `workflow_run` after a successful `Supabase` run on `main`,
so a PR cannot produce it; it remains the post-merge history check.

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
  Management API token.
- **ICE pipeline freshness.** `Install ICE scan schedule` now runs the health
  check with `--install-only`: the Vault secrets and pg_cron rows it writes
  must be present and active, but a crawl that has not succeeded is reported
  with the owner action instead of failing the job. Freshness still fails hard
  in `ice-scan-watchdog.yml` every 20 minutes, which also owns the alert rows
  and the outage issue.

## 7. What we must not do

- Add a deploy step to CI. The host is deployed by the runbook, and a second
  path would be a second source of truth for what is live.
- Gate merges on a hosted platform's commit status. The only statuses that
  matter are the jobs above.
- Put e2e or test flags in a production environment. `NEXT_E2E_BUILD` and
  `CONTACT_SUBMISSION_TEST_MODE` belong to the throwaway CI bundle only.
