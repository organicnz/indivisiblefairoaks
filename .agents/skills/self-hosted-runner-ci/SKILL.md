---
name: self-hosted-runner-ci
description: >-
  Runner and GitHub Actions operational rules for this repository. Use when
  editing .github/workflows, changing runs-on, tuning the e2e build or
  Playwright concurrency, or diagnosing queued, cancelled and "Set up job"
  failures. Delivery runs on the self-hosted ghrunner pool; heavy jobs request
  ram-4g; Lint & Types also requests ARM64; schema-check-trusted.yml and
  auto-assign-issues.yml stay GitHub-hosted because the pool does not admit
  their events.
---

# CI runners

Read [`docs/ci-runners.md`](../../../docs/ci-runners.md) for the current runner
map, measurements and historical record. This skill is the short operating
contract; the doc is the authority when they disagree.

## Non-negotiables

- **Delivery runs on the self-hosted ghrunner pool.** The default is
  `runs-on: [self-hosted, Linux]` (any pool slot). The pool starts an ephemeral
  runner when this repository has queued work, so an empty Actions runner list
  between jobs is normal — not a fleet outage.
- **Heavy jobs request the 4 GiB RAM class: `[self-hosted, Linux, ram-4g]`.**
  `Tests & Coverage`, `Production build`, `Build + E2E (build)` and the four
  `Build + E2E` shards use it. The measured peaks are 640 MiB (unit gate),
  2.45 GiB (e2e build) and about 1 GiB per shard; the old 887 MiB slots
  swapped. `ram-4g` is carried by `pool-backend` (24 GiB, ARM64). It is a
  memory tier, not an arch pin.
- **`Lint & Types` additionally requests `ARM64`:**
  `[self-hosted, Linux, ARM64, ram-4g]`. It is the job where linux-arm64
  matters — zizmor selects its `linux-arm64` release asset, and `tsrs`, Biome
  and oxlint resolve native arm64 binaries. Leave the architecture open on
  every other job.
- **The pool admits only these events:** `push`, `schedule`,
  `workflow_dispatch`, `repository_dispatch`, `pull_request` (same-repo only)
  and `merge_group`. `schema-check-trusted.yml` (`pull_request_target`,
  `workflow_run`) and `auto-assign-issues.yml` (`issues`) stay on
  `ubuntu-latest` with a `GitHub-hosted by exception` comment. Never move them
  to a self-hosted selector; the job would queue forever. Fork PRs are not
  served by the pool.
- **Custom labels come from the reviewed allowlist.** `ram-4g` is not a label
  actionlint knows. It lives in `CUSTOM_SELF_HOSTED_LABELS` in
  `scripts/self-hosted-runner-labels.mjs`; the semantic gate writes a
  temporary `-config-file` from that list and still refuses any repository
  actionlint config. Add a label only with a measurement in
  `docs/ci-runners.md` and an update to `ci-gate-wiring.test.ts`.
- **Caches are GitHub-hosted-only.** Every `actions/cache` step carries
  `if: "runner.environment == 'github-hosted'"` and is skipped on the pool;
  pool runners are ephemeral with no persistent `$HOME`. Cache keys include
  `runner.arch` for any hosted fallback.
- **`Runner Health` stays self-hosted.** It probes the pool itself, discovers
  the registered pool runners through the private sidecar, and probes each
  exporter. An idle expected slot has no runner at discovery, so discovery
  adds that slot's `pool-<slot>` label to the probe matrix and the host's
  on-demand runner must answer. A registered runner already busy with another
  job has its probe deferred, not failed; a queued probe means its slot did not
  accept work.
- **Do not diagnose a queue from the run list.** A queued job and an
  unservable selector look identical there. Ask the runners API while the job
  is running and ask the pool's coverage auditor whether this repository is
  served.
- **Production pushes queue; PR pushes cancel.** `ci.yml` keys PR runs by branch
  with `cancel-in-progress: true`, and push runs by unique run id so a newer
  commit does not kill a run already testing an earlier one. Deploy workflows
  are separate and never share that group.

## Pool runner contract

- Pool runners are **ephemeral containers** on ghrunner slots: they register
  when work is admitted and are removed after the job. There is no host-mounted
  cache and no persistent `$HOME`.
- The pool image already carries Chromium's shared libraries (`libnss3`,
  `libatk`, `libgbm1`, `libasound2t64`, fonts) and the operator tools jobs
  assume (`gh`, `jq`, `git-lfs`). Install Playwright browsers with
  `bun node_modules/@playwright/test/cli.js install chromium` — no
  `--with-deps` and no sudo; the runner user is unprivileged.
- `ram-4g` is derived at admission time from each host's live headroom, not a
  static pool label. `pool-backend` carries it; the small x64 slots carry only
  the base labels plus lower RAM classes.
- Do not add a self-hosted selector to a job whose event the pool does not
  admit, and do not add a custom label literal without the reviewed allowlist.

## Historical self-hosted fleet

The earlier single-slot hosts, the 1 GiB container ceiling and the
registration/DNS incident are recorded in `docs/ci-runners.md`. That record
still teaches the diagnostic rule; do not treat retired labels
(`frontend-runner`, `backend-runner`, `indivisiblefairoaks-runner-1`) as
current selectors.

## Build + e2e contract

`Build + E2E` is split so the build and browser suite each get an ephemeral
pool runner:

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
  exists in a fresh container.

Production builds keep the type check, Sentry wrapper, compression, and
Turbopack cache. Do not turn these e2e-only switches on globally.

The e2e bundle also prunes prerender slugs to a few fixtures and uses local
gallery images through `src/lib/e2e-image-loader.ts`. Production keeps the full
slug set and the real media loader.

## Playwright

- CI always uses `--workers=1`. Two Chromium processes plus `next start` and the
  mock server are still not the contract, even on the 24 GiB `pool-backend`.
- `playwright.config.ts` already sets `workers: 1` when `CI` is true; passing
  the flag again is harmless and explicit.
- Tests that iterate 8+ viewport sizes (for example `header-fit.spec.ts`) use
  `test.slow()` so serial execution does not hit the standard 60-second timeout.
- A full e2e job has a 20-minute ceiling. A run that spends 38 minutes queued
  is not wedged; measure the **job**, not the run.

## Health and diagnosis

```bash
# Registered runners, with labels — not just status. Empty between pool jobs is normal.
gh api repos/:owner/:repo/actions/runners \
  -q '.runners[] | {name, status, busy, labels: [.labels[].name]}'

# Is this a job failure or a job that never started?
gh run view <id> --log-failed | tail -40
gh run view <id> --json jobs --jq '.jobs[] | "\(.name) \(.conclusion)"'
```

- `runner-health.yml` runs hourly on the pool and is fail-closed: an unreadable
  runner list, an offline or unmapped registered runner, a missing/stale sidecar
  or a failed probe is a hard failure. Idle expected slots are auto-forced onto
  their host's on-demand runner; busy registered siblings are deferred, not
  failed. It opens or comments on one long-lived outage issue for discovery
  failures.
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

- Add `actions/setup-node` to a workflow. The toolchain is Bun; a runner
  image's preinstalled Node is only for GitHub's own actions.
- Add `npx` or `bun <bin>` where `bun --bun <bin>` is required.
- Add `--with-deps` or `sudo` to the Playwright install. The pool image carries
  the shared libraries and the runner user is unprivileged.
- Raise a timeout to hide a queue wait. A passing run's wall clock is not a
  failing run's budget.
- Treat `cancelled` or exit 137 as a test failure. Check the job's memory and
  wall clock first.
- Re-add `NODE_OPTIONS: --max-old-space-size=...`; it protects a V8 heap that
  Bun does not have.

## Verification

- Workflow YAML and semantics: `bun scripts/hooks/workflow-yaml.mjs .github/workflows/*.yml`
  and `bun run check:actions` (actionlint with the temporary custom-label
  config; `--self-test` proves both rejection and accepted `ram-4g`). Also run
  the focused `ci-gate-wiring.test.ts` when runner selectors change.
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
