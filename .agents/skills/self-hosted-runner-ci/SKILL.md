---
name: self-hosted-runner-ci
description: >-
  Runner and GitHub Actions operational rules for this repository. Use when
  editing .github/workflows, changing runs-on, tuning the e2e build or
  Playwright concurrency, or diagnosing queued, cancelled and "Set up job"
  failures. Delivery runs on GitHub-hosted runners; `Lint & Types` uses
  ubuntu-24.04-arm for linux-arm64 coverage; Runner Health is the only
  self-hosted workflow.
---

# CI runners

Read [`docs/ci-runners.md`](../../../docs/ci-runners.md) for the current runner
map and the historical fleet record. This skill is the short operating
contract; the doc is the authority when they disagree.

## Non-negotiables

- **Delivery runs on GitHub-hosted runners.** The default is
  `runs-on: ubuntu-latest` (x64, 4 vCPU / 16 GiB). The repository is public, so
  standard GitHub-hosted minutes are free and unlimited.
- **`Lint & Types` is the one ARM64 job: `runs-on: ubuntu-24.04-arm`.** It is
  where the linux-arm64 path matters — zizmor selects its `linux-arm64` release
  asset, and `tsrs`, Biome and oxlint resolve native arm64 binaries. There is no
  `ubuntu-latest-arm` label; name the version.
- **`Runner Health` is the only self-hosted workflow.** It probes the fleet
  itself and cannot run on a hosted VM. With zero registered runners it queues;
  that is the fleet outage, not a CI failure. Do not route delivery jobs back to
  it without a measured reason.
- **Caches are keyed on `runner.arch`.** The ARM64 lint job and the x64 jobs must
  not restore each other's native package caches.
- **Do not diagnose a queue from the run list.** A queued job and an
  unservable selector look identical there. Ask the runners API for status and
  labels.
- **Production pushes queue; PR pushes cancel.** `ci.yml` keys PR runs by branch
  with `cancel-in-progress: true`, and push runs by unique run id so a newer
  commit does not kill a run already testing an earlier one. Deploy workflows
  are separate and never share that group.

## Hosted runner contract

- `ubuntu-latest` and `ubuntu-24.04-arm` are both **4 vCPU / 16 GiB / 14 GB SSD**
  and are created fresh per job. There is no host-mounted cache and no persistent
  `$HOME`.
- Use `actions/cache` for Bun's package cache and Playwright browsers. Cache
  keys include `runner.os`, `runner.arch` and `bun.lock`.
- Playwright browsers need `install --with-deps chromium` on a fresh hosted
  image; the browser cache covers the binary, not the shared libraries.
- Do not add a self-hosted selector just because a job is slow. Measure the job
  first and read the current map in `docs/ci-runners.md`.

## Historical self-hosted fleet

The self-hosted ghrunner pool is not on the delivery path. Its four single-slot
hosts, the 1 GiB container ceiling and the registration/DNS incident are
recorded in `docs/ci-runners.md`. Keep that record for diagnosis if a runner is
ever added back; do not treat its capacity labels (`ram-4g`, `X64`, `ARM64`) as
current selectors.

## Build + e2e contract

`Build + E2E` is split so the build and browser suite each get a fresh VM:

| Job | Ceiling | Does |
|---|---:|---|
| `build-e2e-build` | 40 min | Install, `NEXT_E2E_BUILD=true bun run build`, upload compressed `.next` artifact (no `.next/cache`) |
| `build-e2e-test` | 20 min | Restore artifact, run the full Playwright suite with `--workers=1` |
| `build-e2e` | 5 min | Stable aggregate check name; green only when both halves are green |

For the throwaway e2e bundle only, `next.config.ts` sets:

- `experimental.cpus: 1` — serialize prerender for a deterministic e2e bundle;
- `staticPageGenerationTimeout: 180` — avoid the default-60s retry spiral;
- `typescript.ignoreBuildErrors: true` — types are gated separately by the lint
  job, and `build-e2e` needs that job;
- `compress: false` — no Gzip/Brotli for localhost fixtures;
- `experimental.turbopackFileSystemCacheForBuild: false` — no warm `.next/cache`
  exists in a fresh VM.

Production builds keep the type check, Sentry wrapper, compression, and
Turbopack cache. Do not turn these e2e-only switches on globally.

The e2e bundle also prunes prerender slugs to a few fixtures and uses local
gallery images through `src/lib/e2e-image-loader.ts`. Production keeps the full
slug set and the real media loader.

## Playwright

- CI always uses `--workers=1`. Two Chromium processes plus `next start` and the
  mock server are still not the contract, even with 16 GiB.
- `playwright.config.ts` already sets `workers: 1` when `CI` is true; passing
  the flag again is harmless and explicit.
- Tests that iterate 8+ viewport sizes (for example `header-fit.spec.ts`) use
  `test.slow()` so serial execution does not hit the standard 60-second timeout.
- A full e2e job has a 20-minute ceiling. A run that spends 38 minutes queued
  is not wedged; measure the **job**, not the run.

## Health and diagnosis

```bash
# Registered runners, with labels — not just status.
gh api repos/:owner/:repo/actions/runners \
  -q '.runners[] | {name, status, busy, labels: [.labels[].name]}'

# Is this a job failure or a job that never started?
gh run view <id> --log-failed | tail -40
gh run view <id> --json jobs --jq '.jobs[] | "\(.name) \(.conclusion)"'
```

- `runner-health.yml` is the only self-hosted workflow. It runs hourly and is
  fail-closed: an unreadable runner list, an offline registered runner, or an
  expected fleet slot that is neither registered nor forced is a hard failure.
  It opens or comments on one long-lived outage issue. With zero registered
  runners it queues, which is the fleet outage it exists to report.
- The health discovery rejects a registered runner that is already **busy**
  instead of queueing a probe behind it. GitHub starts a job's
  `timeout-minutes` only after a runner picks it up, so a queued probe cannot be
  bounded by that ceiling.
- The wedged-run guard cancels a run only when one of its **in-progress jobs**
  is older than 50 minutes. It does not use the run's `startedAt`; a long queue
  wait must not kill a healthy job.
- A `Set up job` failure with
  `_PipelineMapping/.../PipelineFolder.json` access denied is a runner
  filesystem ownership problem, not a code failure. Confirm the runner name,
  then clear `_PipelineMapping` on that host and restore ownership to the
  runner's user. Do not start by deleting `_work`.
- A missing `ghrunner-network.service` or a podman network with DNS enabled
  makes the runner fail to register before any job starts. On a custom network,
  podman takes the resolver from the network; `--dns` is silently ignored.
  `--disable-dns` is the lever.

## Do not

- Add `actions/setup-node` to a workflow. The toolchain is Bun; a hosted image's
  preinstalled Node is only for GitHub's own actions.
- Add `npx` or `bun <bin>` where `bun --bun <bin>` is required.
- Add `sudo` by hand. `install --with-deps` is the one sanctioned use, because
  Playwright installs browser system dependencies with apt.
- Raise a timeout to hide a queue wait. A passing run's wall clock is not a
  failing run's budget.
- Treat `cancelled` or exit 137 as a test failure. Check the job's memory and
  wall clock first.
- Re-add `NODE_OPTIONS: --max-old-space-size=...`; it protects a V8 heap that
  Bun does not have.

## Verification

- Workflow YAML: inspect the diff, then run the job on GitHub; there is no local
  GitHub Actions runner.
- Workflow security: `bun run check:workflows` after editing any workflow. It
  runs pinned zizmor offline in `Lint & Types`. Template-injection findings are
  fixed by moving the value through `env:`; other rules have their own fix
  (scope a permission, redesign the trigger, pin the ref). Only a deliberate
  construct gets a reasoned `# zizmor: ignore[rule]`. See
  `docs/workflow-security.md`.
- Runner health from a workstation: `bash scripts/check-runners.sh`.
- Docs and numeric claims: `bun scripts/check-doc-claims.mjs`.
- E2E config changes: build with `NEXT_E2E_BUILD=true bun run build` and run the
  affected spec with `--workers=1`; do not infer a pass from a config diff.
