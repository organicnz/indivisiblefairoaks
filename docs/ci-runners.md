# CI runners

> What actually runs this repository's workflows, what stops them, and how to
> tell the difference. Read this before changing a `runs-on:` line. The
> operating contract is also summarized in
> [`.agents/skills/self-hosted-runner-ci/SKILL.md`](../.agents/skills/self-hosted-runner-ci/SKILL.md).

## The short version

**Delivery runs on the self-hosted ghrunner pool.** The pool starts an
ephemeral runner on a pool slot when an authorised repository has queued work
and removes it after the job. An empty registered-runner list between jobs is
normal; it is not evidence of a fleet outage.

| Job | Runner | Why |
|---|---|---|
| `Lint & Types` | `[self-hosted, Linux, ARM64, ram-4g]` | linux-arm64 coverage (zizmor's `linux-arm64` asset, `tsrs`, Biome, oxlint) on the 24 GiB ARM64 `pool-backend` |
| `Tests & Coverage`, `Production build`, `Build + E2E` (build + e2e shards) | `[self-hosted, Linux, ram-4g]` | measured peaks from 640 MiB to 2.45 GiB; the 4 GiB memory class is carried by `pool-backend` |
| other `ci.yml` jobs | `[self-hosted, Linux]` | light jobs: change scope, dependency audit, token-free schema checks, aggregate check |
| `Supabase` (manual rollback repair) | `[self-hosted, Linux]` | `workflow_dispatch` is admitted by the pool |
| scheduled audits and ops (`secret-audit`, `schema-hygiene`, `supabase-type-freshness`, `dependency-audit`, `ice-scan-watchdog`, `walle-refresh`, `warm-ice-feed`, `apply-migrations-manual`) | `[self-hosted, Linux]` | `schedule` and `workflow_dispatch` are admitted by the pool |
| `Runner Health` | self-hosted pool (discovery/probe labels) | it probes the pool itself |
| `Schema checks (PR, trusted)` and `Migration History` (`schema-check-trusted.yml`) | `ubuntu-latest` | exception: the pool does not admit `pull_request_target` or `workflow_run` |
| `Assign issue to @organicnz` (`auto-assign-issues.yml`) | `ubuntu-latest` | exception: the pool does not admit `issues` events |

The pool admits `push`, `schedule`, `workflow_dispatch`,
`repository_dispatch`, `pull_request` (same-repository PRs only) and
`merge_group`. It rejects everything else, including fork PRs. That is why
`schema-check-trusted.yml` and `auto-assign-issues.yml` keep `ubuntu-latest`:
a self-hosted selector there would wait forever. Both are token-scoped
public-repository jobs and draw no hosted minutes. A fork PR to `ci.yml` also
has no pool runner; same-repo PRs and `main` pushes get the full gate.

`[self-hosted, Linux]` matches any pool slot. `ram-4g` is a live memory class
derived by ghrunner at admission time; it is a RAM grade, not an architecture
pin. Only `lint` requests `ARM64` explicitly, because that is the one job whose
architecture changes what is tested. Pool labels are matched
case-insensitively (`Linux`, `ARM64`). Caches are GitHub-hosted-only: every
`actions/cache` step is guarded with
`runner.environment == 'github-hosted'`, because a pool runner is ephemeral and
has no persistent `$HOME`. Playwright installs browsers without `--with-deps`;
the pool image already carries Chromium's shared libraries and the runner user
has no sudo.

`ram-4g` is not a label actionlint knows. The semantic gate writes a temporary
config from the reviewed `CUSTOM_SELF_HOSTED_LABELS` list in
`scripts/self-hosted-runner-labels.mjs` (`ram-4g` only) and still refuses any
repository-level actionlint config. A new custom label is a reviewed change to
that list and to `ci-gate-wiring.test.ts`.

**Push runs queue; PR runs cancel.** `ci.yml` keys production pushes by their
unique run id, so a newer push queues behind a run already testing an earlier
commit instead of cancelling it; pull-request runs keep the branch-scoped group
and still cancel their predecessors. Deployments are separate workflows and are
never affected.

**The gate is branch-explicit.** `ci.yml` runs on pushes and pull requests for
`main` and `ice-alerts-community-first`. The feature branch and every PR
targeting `main` force the full scope, including docs-only changes: a branch or
PR gate that silently skips the heavy jobs based on the changed-file list is a
gate that can report green while measuring a subset. On `main` pushes, the
docs-only skip remains for changes that cannot affect runtime behavior; every
required check is produced before a PR can merge.

## Historical record

The sections below describe the earlier single-slot fleet and the measurements
taken on it. They are retained because the diagnostic lessons still apply to
the ghrunner pool: a queued job and an unservable selector look identical in
the run list, and an empty runner list is only meaningful against what the pool
is expected to register.

### What actually went wrong, for weeks

**The runner could not register itself, so no X64 runner existed.** Every job sat
`queued`. Its entrypoint mints a registration token from `api.github.com` before
starting, and it could not resolve the name:

```
curl: (6) Could not resolve host: api.github.com
```

The cause was the podman network, not the labels. `ghrunner` was created with
DNS enabled, so containers received podman's embedded resolver at `10.89.0.1`
(aardvark-dns). aardvark-dns forwards to the host's resolver — and this host runs
systemd-resolved on `127.0.0.53`, a **loopback-only** stub that a bridge network
cannot reach. No upstream, no DNS.

Evidence that isolates it from everything else:

| Check | Result |
|---|---|
| raw-IP egress from the `ghrunner` network | works (`http://1.1.1.1` → `301`) — NAT is fine |
| default `podman` network (`dns_enabled: false`) | resolves — podman injects the real upstream itself |
| `podman run --dns 1.1.1.1` on `ghrunner` | **silently ignored**; container still got `10.89.0.1` |
| same network recreated with `--disable-dns` | container gets `nameserver 168.63.129.16`, resolves, `github=200` |

`--dns` being ignored is the detail worth remembering: on a custom network podman
takes the resolver from the network, so the only lever is the network's own
`dns_enabled` setting, or a real nameserver on the host.

**Fix applied 2026-10-04**, rootless, on the ghrunner host:

```sh
systemctl --user stop ghrunner-personal-indivisiblefairoaks.service ghrunner-foodshareclub-1.service
podman network rm -f ghrunner
podman network create --disable-dns --subnet 10.89.0.0/24 ghrunner
systemctl --user start ghrunner-personal-indivisiblefairoaks.service ghrunner-foodshareclub-1.service
```

Both containers went from crash-looping to `healthy` within seconds and the
runner registered as `indivisiblefairoaks-runner-1`.

> **This reverts on reboot.** `ghrunner-network.service` recreates the network
> from the fleet definition, which does not pass `--disable-dns`. The durable fix
> is that one flag in `../ghrunner`; until it lands, re-apply the commands above.

### The diagnostic trap

The runners page listed a **single** runner — `personal-organicnz`, a
hand-registered ARM64 Mac — and nothing else. That was accurate rather than
misleading: the real runner was missing because it had never registered.
"The selector matches no runner" and "the runner does not exist" are
indistinguishable from the repository, and an ARM64/X64 partial overlap looks
exactly like a label bug.

**Never diagnose this from the run list**, where a queued job and an unservable
selector are identical. Ask for `.runners[].status` **and**
`.runners[].labels[].name` — then confirm the runner you *expect* is on that
list at all, rather than only that its labels match.

### The host is still the ceiling

The container runs with `Memory=1073741824` (1024 MiB),
`MemorySwap=4294967296` (4096 MiB, backed by 6 GB host swap) and `CpuQuota=150000`.
Jobs end `cancelled` rather than `failed` once the cgroup is exhausted, and
`cancelled` there means the host ran out of room — it is not a verdict on the code.
On 2026-11-26 the e2e prebuild and the browser suite were split into
`build-e2e-build` and `build-e2e-test`; the build disables Turbopack's persistent
cache for the throwaway e2e bundle (see below).

> **Superseded 2026-10-20 — the `NODE_OPTIONS` caps are gone, and they were
> already inert.** Every process in these jobs now runs on Bun's runtime, and
> Bun does not read `--max-old-space-size` from `NODE_OPTIONS`: measured on Bun
> 1.4.4, the heap limit is ~48 MB whether the variable is 768, 1280, 3584 or
> absent. The caps were protecting a V8 heap that no longer existed, and
> reading like a safety rail over a cliff that was not there.
>
> What actually keeps the jobs inside 1024 MiB is unchanged and real:
> `experimental.cpus: 1` for the e2e build (so prerendering is serial rather
> than one worker per host CPU) and `--workers=1` for Playwright (so one
> Chromium fights the build for memory instead of several). The measurements
> below are kept as the record they are; the heap numbers in them describe a
> V8 pipeline that no longer exists.

### Build + E2E is split (2026-11-26)

The merged `Build + E2E` job spent 42 minutes in its Build step on 2026-11-26
and never reached the Playwright suite. It is now two jobs plus a tiny aggregate:

- `build-e2e-build` installs, runs `NEXT_E2E_BUILD=true bun run build`, and
  uploads a compressed `.next` artifact with `.next/cache` excluded;
- `build-e2e-test` starts in a fresh 1 GiB container, restores that artifact,
  and runs the same full suite with `--workers=1`;
- `build-e2e` is the stable `Build + E2E` check name and is green only when both
  halves are green.

The e2e bundle resolves remote gallery media through the repository's local
`public/images/gallery` fixtures (`src/lib/e2e-image-loader.ts`). A runner's path
to Supabase Storage was slow enough that the image optimizer's upstream fetch
timed out and every `page.goto()` waited on the same banner image. It returns
those fixture paths directly: setting `images.loader` to `custom` disables the
built-in `/_next/image` endpoint, so a wrapped URL returns the 404 page and every
photo falls back to its placeholder plate. The gallery fallback spec intercepts
`**/images/gallery/**` instead; production keeps Next's default loader and the
real media.

The e2e job has a 20-minute ceiling. `runner-health.yml` cancels a run only when
one of its **in-progress jobs** is older than 50 minutes, not when the run itself
is old: on 2026-11-26 the run spent 38 minutes queued, then its healthy e2e job
was cancelled by the old run-age rule at 26 minutes of work.

A route's **structural** wait — the `<main>` landmark and `h1` that
`gotoRoute()` requires — uses the same 20-second budget as the navigation
itself, not Playwright's 10-second `expect` default. That was measured on
2026-11-28 (run `46120207279`): the host ran at roughly 7× the 5.9-minute
baseline, five pages took 10–25 seconds to reach `main`, and every one of those
failures was that wait rather than a missing landmark. Content assertions keep
the 10-second budget; only the navigation that has already committed gets the
time the navigation is already given.

### The e2e suite runs as four shards, because the cost is per test

Run `46120207279` also cancelled at its 20-minute ceiling after 60 of 135
tests. Profiling that log against the same commit's local baseline is what
settled the shape of the fix:

| Test shape | Local | Loaded host | Ratio |
|---|---:|---:|---:|
| 42 page loads in one test (a11y sweep) | 34.3 s | 37.6 s | 1.1× |
| one context, one navigation, assertions | 0.17–0.21 s | 16–52 s | 100–245× |
| `request`-only, no page | 0.01–0.78 s | 0.03–2.0 s | 2.6–7× |

The pages are not the cost: the a11y sweep visits the same 21 routes twice in
37.6 s, while a single navigation took 16–52 s. What is expensive on that host
is the per-test fixture — a fresh browser context and its first render against
a `next start` that is swapping — and that is a fixed cost per test, so it
divides cleanly across jobs.

The first sharded run measured both halves of the budget, and three shards was
not enough (run `46172716520`, attempt 2, 2026-11-28):

| Shard | Host | Setup | Tests | Outcome |
|---|---|---:|---:|---|
| 1/3 | `pool-backend` | 2m16s | 2m13s (47 tests) | green in 3m07s |
| 2/3 | `ghrunner-2` | 5m46s | 51 tests, unfinished | cancelled at 20m |
| 3/3 | `ghrunner-3` | 6m45s | 39 tests, unfinished | cancelled at 20m |

Setup does **not** shard, and it is not small: `bun install` took 2m09–2m23 and
the Playwright browser download 2m05–2m33 on the hosts that do not have the
browser baked into the runner image. On the healthy host tests ran at 2.8 s
each; on the loaded hosts the shards were still testing at 14 minutes. At the
19 s per test measured on the loaded host, 50 tests plus 6m45s of setup is
about 22 minutes — over the ceiling, which is what the cancellation shows.

`build-e2e-test` is therefore a matrix of **four** shards, each in its own
1 GiB container with its own server and its own unchanged 20-minute ceiling.
The first split used `--shard=N/4` (file-granular, so a spec never straddles two
jobs); the full suite now selects a shard with `E2E_SHARD`, and only a draft
PR's smoke subset still passes `--shard`.
That split's balance from `--list` was 34, 36, 32 and 36 entries (the extra one
per shard is the setup project). Its worst shard was 36 tests: 11.4 minutes at
19 s per test plus 6.5 minutes of setup is about 18 minutes, inside the
ceiling. On the 5.9-minute baseline the same shard is about four minutes.

At the time, the pool had three slots, so a fourth shard waited for one to free
up. That wait is in the run's wall clock, not in any shard's budget:
`timeout-minutes` applies per job. The cost of the split is four installs and
four servers; total Supabase requests are unchanged, and instantaneous
concurrency goes from one request to four. (The full suite now serialises the
four shards on the single `ram-4g` host instead; see below.)

Sharding **inside one container** was tried before and reverted: two servers
in the same 1 GiB container lost their servers mid-run, competing for the
memory the browser needed. These are separate jobs on separate hosts, so that
failure mode is absent.

### The four shards are measured, not counted (2026-11-30)

`--shard=N/4` divides by file and balances by **test count**. Cost is not
count. Run `46467956783` reported, in test seconds per shard:

| Shard | Host | Reported test time | Outcome |
|---|---|---:|---|
| 1/4 | `pool-ghrunner-1` | 1026 s | cancelled at 20:00 |
| 2/4 | `pool-backend` | 26 s | green in 2m |
| 3/4 | `pool-ghrunner-3` | 485 s | cancelled at 20:00 |
| 4/4 | `pool-backend` | 78 s | green in 2m |

`a11y.spec.ts` alone was one test case scanning 21 routes twice: 3.2 minutes on
the first attempt and 3.1 on the retry, neither reaching its fifth page.

`e2e/shards.ts` held the first partition, derived from that run: heaviest spec
first into the lightest shard, with at most one spec of 150 s or more per
shard. The totals were 483 / 483 / 483 / 482 s, and each shard owned exactly
one of the expensive specs. The config reads `E2E_SHARD`, and
`assertPartitionCovers()` throws if any `e2e/*.spec.ts` is missing from the
table — a new spec cannot silently run in no shard.

That partition was measured against a host and a suite that no longer exist:
the `load`-event waits were removed, the a11y sweep became two tests, and the
shard jobs moved to `pool-backend`. The weights were therefore re-derived on
the host that runs them — see "The pin is measured, and the partition was
re-derived on the host" below.

The 20-minute ceiling, the per-test timeout, the retry count and the shard
count are unchanged.

Two spec-level defects were removed at the same time, both measured:

- `header-fit.spec.ts` and `header-content.spec.ts` waited for the `load`
  event, which waits on every image, font and iframe. On the loaded host one
  `header-fit` test spent 168 s there and `header-content` 144 s. Both now use
  `gotoRoute`'s commit boundary — the rule `navigation.ts` already documents.
- The a11y sweep is one test per theme instead of one for both. 42 scans under
  a single 180-second budget fails wherever the budget runs out; 21 scans per
  test gets its own timeout and its own retry.

A draft PR's smoke subset keeps Playwright's `--shard` (a fine division for
five files) and clears `E2E_SHARD`, so the two filters cannot intersect and
select nothing.

### The pin is measured, and the partition was re-derived on the host (2026-11-30)

Run `46499917950` is the first green four-shard run after the move, and it is
what the capacity pin was for:

| Job | Host | Wall clock | Reported test time | Result |
|---|---|---:|---:|---|
| build | `pool-backend` | 1m18s | — | green |
| e2e 1/4 | `pool-backend` | 1m25s | 32.4 s | 21 passed, 7 skipped |
| e2e 2/4 | `pool-backend` | 2m48s | 1m54s | 54 passed, 1 skipped |
| e2e 3/4 | `pool-backend` | 1m51s | 56.7 s | 25 passed, 7 skipped |
| e2e 4/4 | `pool-backend` | 3m09s | 2m12s | 23 passed, 1 skipped |

Every job finished under four minutes against the unchanged 20-minute ceiling;
the same suite, whose shard was cancelled at 22 minutes on `pool-ghrunner-2`,
finished its longest job in 3m09s. The 16 skips are the four `auth.setup.ts`
runs plus the credential-gated cases: the six seeded tests in
`admin-authenticated.spec.ts`, five in `mfa-challenge.spec.ts`, and the seeded
case in `visual-editor-shell.spec.ts`. At the time of that run the repository
had no E2E admin secrets, so they skipped by design rather than weakening an
assertion — and the skips were not evidence that those surfaces pass.

**Status 2026-12-07:** the three `E2E_ADMIN_*` secrets now exist and the one
MFA-enrolled admin fixture drives those formerly skipped cases. The admin
create/edit/delete
test remains skipped because it writes a real CRM row and requires
`E2E_ALLOW_DB_WRITES=1`; see [`ci-secrets.md`](./ci-secrets.md). The setup
project now runs only in the shard that selects `admin-authenticated.spec.ts`
(currently 4/4); shards 1–3 no longer repeat the sign-in/TOTP flow.

From the build's start to the aggregate job's completion — the window used for
every phase figure here — the phase took 20m43s of wall clock for 10m31s of job
time. The four jobs share one `ram-4g` runner with other repositories' work —
the gap between shard 1 finishing and shard 3 starting was 5m33s — and that
queueing is capacity, not suite cost. It is also the reason this job is a
fixture rather than a merge gate.

The re-derived partition's first run is `46508336553` (2026-11-30): same host,
same ceiling, retries unchanged.

| Job | Wall clock | Reported test time | Result |
|---|---:|---:|---|
| build | 1m33s | — | green |
| e2e 1/4 (a11y) | 2m18s | 1.4m | 2 passed, 1 skipped |
| e2e 2/4 (ice-alerts) | 2m37s | 1.7m | 22 passed, 1 skipped |
| e2e 3/4 | 2m47s | 1.9m | 49 passed, 6 skipped, 1 flaky |
| e2e 4/4 | 2m16s | 1.3m | 49 passed, 8 skipped |

The flake was a budget mismatch in the gate, not a missing heading:
`structure.spec.ts` gave `/this-page-does-not-exist` 2 seconds to produce its
h1, while `gotoRoute` allows 20 seconds for the same shell. The run caught the
page between its streamed `main` and its h1, and the retry passed. The spec now
waits on the navigation budget, and a missing h1 is still reported as a finding.

This run also shows the cost of one runner: shard 1 waited 21 minutes for the
host while another repository's job held it, so the phase took 27m51s of wall
clock for 11m31s of job time. Run `46499917950` was 20m43s for 10m31s. The work
is under twelve minutes on the host; the rest is queueing, which is capacity
and not suite cost.

The pinned-host run is `46523025476` (2026-11-30, commit `5e06ec34`): the first
whose unit gate and lint ran on `ram-4g` by selector rather than by scheduler
luck.

The unit gate and lint are recorded once, in the table under "The unit gate
is not sharded"; this table is the e2e phase only.

| Job | Host | Wall clock | Reported test time | Result |
|---|---|---:|---:|---|
| build | `pool-backend` | 1m06s | — | green |
| e2e 1/4 (a11y) | `pool-backend` | 2m32s | 89.4 s | 2 passed, 1 skipped |
| e2e 2/4 (ice-alerts) | `pool-backend` | 2m34s | 91.1 s | 22 passed, 1 skipped |
| e2e 3/4 | `pool-backend` | 2m19s | 79.9 s | 50 passed, 6 skipped |
| e2e 4/4 | `pool-backend` | 2m15s | 73.0 s | 49 passed, 8 skipped |

The e2e jobs ran 22:32:15–22:47:22 (15m07s) for 10m46s of job time. The build
waited 43 s; the four shard waits were 1m10s, 4m31s, 7m45s and 11m01s. Before
the phase began, `Lint & Types` waited 12m05s for the same host (see the
unit-gate table). That is the cost of one host, not of the suite.

The four JSON reports were read back through the artifacts API and parsed with
the recipe in "Rebalancing" below: descend every `suites[]` (the top level is
files with `specs: 0`; the specs sit one level down), summing
`tests[].results[].duration` per `file`. The listing named
`playwright-timings-1` (2,820 B), `-2`
(4,257 B), `-3` (7,620 B) and `-4` (7,256 B); each unzips to
`playwright-results.json` and sums to the test times in the table above. Across
the four: 123 passed, 16 skipped, 0 unexpected, 0 flaky. A skip contributes no
duration, and `auth.setup.ts` costs 0 s in every shard.

Run `46540076161` (2026-12-01, commit `799ab970`) repeated it on the same host: `Tests & Coverage` 5m16s, `Lint &
Types` 33s, build 1m16s, and shard walls 2m29s / 2m26s / 2m23s / 2m20s. The
phase ran 00:03:41–00:18:41 (15m00s) for 10m54s of job time. Its artifacts
(`playwright-timings-1` 2,861 B, `-2` 4,298 B, `-3` 7,676 B, `-4` 7,317 B)
parse to 89.3 / 91.3 / 78.1 / 79.8 s — 338.5 s for 123 passed and 16 skipped,
0 unexpected, 0 flaky — a 1.08× heaviest-to-mean ratio, inside the 1.25× guard.

Every repository job in `ci.yml` is green on `5e06ec34`, `3c034e47` and
`799ab970`. The only red job in that workflow was the hosted deployment job: the
external service answered `HTTP 402` with `DEPLOYMENT_DISABLED` (a fair-use
block), which is not a repository check. The job was removed on 2026-12-07 when
the app moved to the self-hosted host
([`ops/self-hosted-backend.md`](./ops/self-hosted-backend.md)). The separate `Runner Health` workflow
also failed on `3c034e47` at `Verify pool registration` on `pool-ghrunner-1`;
that is fleet state, tracked by that workflow rather than here.

**The partition is balanced for the pinned host, and that is a trade-off.**
The current shards carry 39, 3, 42 and 72 spec tests, because the cheap specs no
longer have to be spread against a starved host's per-test cost; the count-based
split's worst shard was 36 tests, and the first measured partition's was 54. If the
`ram-4g` pin were dropped, the same host that measured 19 s per test would need
about 17.5 minutes for those shards before setup — at the unchanged 20-minute
ceiling. So the pin is load-bearing rather than an optimisation, and the reason
the ceiling still holds is that the suite runs on the host that can hold it.

**The partition was re-derived from the current artifacts, because the old
weights no longer described the suite.** The 483/483/483/482 table came from run
`46467956783`, where `load`-event waits and a single 42-scan a11y test
dominated. On `pool-backend` those weights divided the suite 29 / 111 / 53 /
129 s — 4.4× between the lightest and the heaviest shard. The current table,
measured per spec in the four `playwright-timings-*` artifacts of run
`47961622802`, is 71.8 / 66.8 / 70.8 / 80.9 s over 290.3 s of spec time (264.9 s
of CI spec time plus 5.2 s locally for the new account-entry coverage, 0.5 s for
the renamed-page redirect and a 20.0 s allowance for the opt-in MFA lifecycle
spec). The precise CI-plus-local sum is 290.1 s; one-decimal rounding accounts
for 0.2 s.
`ice-alerts` is the only spec over 60 s and shares shard 1 with four cheap
checks; `a11y` is paired with the structure sweep in shard 2. The per-shard JSON
totals run higher because each shard pays 3–4 s of worker startup and the admin
shard pays setup time; the weights deliberately exclude it.

`assertCostModel()` enforces that table at config load: every assigned spec
must have a measured, positive weight, a shard may own at most one spec of
60 s or more, and the heaviest shard may not exceed 1.25× the mean. A new spec
cannot be added without measuring it, and a heavy spec cannot be dropped into
a full shard — the two ways a measured partition rots back into a counted one.

### Rebalancing

1. Run the suite on `ram-4g` (`E2E_SHARD=…` or the whole suite).
2. Download the run's `playwright-timings-*` artifacts and walk the JSON
   recursively: the top-level `suites[]` are files with `specs: 0`, and the
   specs sit in nested `suites[]`, so descend every level and sum
   `tests[].results[].duration` per `file`. Keep retries — a spec that needs a
   retry costs that too, and the workflow writes the report even for a failed
   shard.
3. Update `SPEC_SECONDS` in `e2e/shards.ts`, then assign heaviest-first into
   the lightest shard, at most one spec of 60 s or more per shard. That table
   is the only copy of the weights; the guards refuse a partition that breaks
   the rule.

### The server was not the thing that stopped answering

The 20-second `goto` timeout reads like a blocked server. Measured under the
runner's own envelope (`--memory=1024m --memory-swap=5120m --cpus=1.5`, the CI
build artifact, the same route list), it is not:

| Measurement | Result |
|---|---|
| 21 a11y routes, one context | 41.6 s total |
| First byte per route | 19–390 ms |
| First navigation in a fresh browser context | 0.30–1.06 s |
| Container memory at the same time | 346 MiB of 1024 MiB |

What the same host also does is serve other repositories: while that probe ran,
the host's `pool-ghrunner-1` runner container was at 15.3% CPU with no job from
this repository in flight. On the failing run the shard's pages cost ~50 s each
(a11y reached its fourth page in 180 s) — a browser that cannot get CPU, not a
server that cannot answer. The remedies are headroom per job (the measured
partition) and deleting waits that multiply host load (`load`, 42 scans under
one budget), not a longer timeout.

### The unit gate is not sharded, and the reason is measured

The same question was asked of `Tests & Coverage`, because it is the other job
whose wall clock is set by the host. On 2026-11-28 (run `46192257912`, job
`141126565019`, `pool-ghrunner-2`) it was cancelled at its 30-minute ceiling
having run **141 of the suite's 383 files**:

| | |
|---|---:|
| Job wall clock | 30m52s, cancelled |
| `bun install` | 1m48s |
| Reported test time (141 files, 2 797 tests) | 859s |
| Environment + module graph, charged once per file | ~760s (47%) |

The reported test time is what `--shard` divides, and the per-file half divides
with it. At the rate this run was going the full suite needs about 70 minutes
in one job; four shards of that work, plus ~2.5 minutes of setup each, is about
20 minutes. It is the same arithmetic that made the e2e split work.

It cannot be done, because the gate's arithmetic is per run rather than per
shard. Measured with a two-way split over two suites and one measured module:

- shard 1/2 imported `sanitize.test.ts` and reported **0% for
  `src/lib/base64.ts`**, failing a 100% threshold for a file its half never
  loads;
- shard 2/2 imported `base64.test.ts` and reported **100%** for the same file.

So coverage under `--shard` is computed over the files that shard imported, not
over the suite. `--merge-reports` replays the results, but
`@vitest/coverage-v8` 5.1.0 implements no `mergeReports`, so it merges no
coverage map and checks no threshold — a merged run produces no coverage report
at all. Splitting the gate would either fail on files a shard does not import
or stop measuring them, which is the same objection that kept `test.projects`
out.

The unit gate therefore stays one job with one coverage map. When the host is
quiet the same job finishes in 3m29s–5m16s; when it is not, it needs longer
than its ceiling, and the variance is the host's. Dividing it needs a coverage
merge that preserves the per-file floors — a change to the gate itself, to be
built and verified as one.

**The variance was the host's, and the host is selectable (2026-11-30).**
`Tests & Coverage` and `Lint & Types` now run on
`[self-hosted, linux, ram-4g]` — the same capability as the e2e build and the
four shards. The observations behind it, all from job timestamps:

| Run | Job | Host | Wall clock |
|---|---|---|---:|
| `46499917950` | Tests & Coverage | `pool-backend` | 5m29s |
| `46508336553` | Tests & Coverage | `pool-ghrunner-1` | 7m14s |
| `46517157852` | Tests & Coverage | `pool-ghrunner-2` | 30m52s, cancelled at the 30-minute ceiling |
| `46519008993` | Tests & Coverage | `pool-backend` | 8m09s (unpinned; the scheduler picked the host) |
| `46523025476` | Tests & Coverage | `pool-backend` | 5m24s (pinned) |
| `46531133069` | Tests & Coverage | `pool-backend` | 5m37s (pinned) |
| `46540076161` | Tests & Coverage | `pool-backend` | 5m16s (pinned) |
| `46519008993` | Lint & Types | `pool-backend` | 34s |
| `46517157852` | Lint & Types | `pool-ghrunner-1` | 1m12s |
| `46523025476` | Lint & Types | `pool-backend` | 31s (pinned) |
| `46540076161` | Lint & Types | `pool-backend` | 33s (pinned) |

The 30-minute timeout, the retries and the single coverage map are unchanged.
The gate no longer runs on a host with 887 MiB of physical RAM against a
640 MiB peak; the cost is that the merge gates serialise on one runner, which
is the trade the e2e phase already makes — in `46523025476`, `Lint & Types`
waited 12m05s behind the unit gate before running its 31 s.

### The unit gate is one process, and that is measured too

`fileParallelism: false` had no recorded reason. It was added by `f635a846`
(2026-10-16, a widgets/choir feature PR) with no comment, no doc and nothing in
the commit message, then carried through the environment rewrite in `555b8975`
without being revisited. The per-file setup measured above made that worth
testing. It is still required — not for correctness, for memory.

Measured on the full suite (`CI=true bun --bun vitest run --coverage`), on a
30-core / 96 GiB workstation, on the real gate. Peak is the RSS sum over the
whole process tree, sampled every 0.5 s:

| Configuration | Wall | Peak RSS | Gate result |
|---|---:|---:|---|
| `fileParallelism: false` (current) | 112.2 s | 640 MiB | 383 files, 5 396 tests, thresholds met |
| `--fileParallelism --maxWorkers=2` (forks) | 59.0 s | 1 052 MiB | identical |
| … plus `coverage.processingConcurrency=1` | 58.6 s | 979 MiB (1 062 peak) | identical |
| … `--pool=threads --maxWorkers=2` | 56.1 s | 1 358 MiB | identical |
| `--no-isolate` | 56.8 s | 1 494 MiB | **36 files / 412 tests fail** |

"Identical" means the same 383 files and 5 396 tests passing, and the same
coverage — 96.35 / 89.05 / 98.79 / 97.73 (statements / branches / functions /
lines). The parallel variants are correct; they do not fit. Every one peaks at
or above the container's 1 024 MiB cap and above the 887 MiB the host actually
has, because the peak is two DOM-heavy files overlapping: 400–670 MiB is the
steady state, and the 1 062 MiB reading is a single 0.5 s sample at 18.7 s.

The 1.9× is also a 30-idle-core number. The runner is 2 vCPU with a 1.5-CPU
quota, shared at load ~12; a second worker there can only spend spare quota,
and it doubles the memory that is already the reason the host swaps.

`isolate: false` is rejected twice over: 36 files fail once state survives
between them, and it raises the peak rather than lowering it, because one
process accumulates every module graph.

The third lever — per-file jsdom setup — has nothing in it. `new JSDOM`
measures **4 ms** (50 constructions in 179 ms), and 161 test files declare the
DOM environment, so construction is about 0.6 s of a 112 s run. Sharing one
window across files to save that is `isolate: false` under another name.

So the config keeps one fork, and now says why. On this host the unit gate's
lever is capacity, not configuration.

### Two workers with a memory-aware order: 2× faster, still not shippable

The next pass asked whether the transient heavy-heavy overlap could be ordered
away. It can be reduced, not removed.

Profiling the full suite under two forks with the JSON reporter gives per-file
start and end times, and correlating them with a 0.2 s RSS sample names the
spike exactly: at +16.3 s `VisualEditOverlay.composer.test.tsx` and
`VisualComposerInspector.test.tsx` open together and take the tree from ~600
to 1 058 MiB. Isolated runs (one file, one worker, coverage on) put the
visual-edit group at 506–605 MiB, twenty DOM files at 313–449 MiB and node
files at 190–288 MiB. Pair probes: heavy + heavy 994 MiB, heavy + node 740 MiB,
heavy + `CRMPanel` 584 MiB, node + node 396 MiB.

A custom `BaseSequencer` was built to pair each run of visual-edit files with a
single long file that outlasts it, so the two workers separate into a heavy
lane and a buffer lane. It is applied — the first six files start exactly as
planned — and it is a real 2×.

The first readings of it (752 / 896 / 1 017 MiB) were taken while the per-file
profile sweep was still running, so they are contaminated by that load — the
same load that also pushed a single-fork run to 836 MiB. The experiment was
repeated on a **quiet host**, interleaved with the single-fork gate so both
were measured under identical conditions and nothing else ran:

| Full suite, quiet host | Wall | Peak RSS |
|---|---:|---:|
| two forks + memory-aware order | 56.6 s | **1 042 MiB** |
| single fork (shipped config) | 106.2 s | 641 MiB |
| two forks + memory-aware order | 54.6 s | **753 MiB** |
| single fork (shipped config) | 106.0 s | 645 MiB |

The baseline reproduces at 641–645 MiB. The sequencer does not: 753 MiB on one
run, 1 042 MiB on the next, with nothing else running. The earlier spread was
noise-contaminated; the conclusion survives clean measurement, because the
peak is scheduling-dependent and can cross the 887 MiB host line at any time.

The cause is arithmetic rather than tuning. A buffer holds the other worker
only if it is *longer* than the heavy run it covers, and every long file in this suite is
itself heavy: `CRMPanel` 449 MiB, `CRMBroadcastComposer.history` 379 MiB,
`crm-mutations` 263 MiB against a 9.6 s runtime. A buffer that outlasts a 3.8 s
visual-edit file therefore adds ~450 MiB at the same moment — the 900 MiB
handoff. Short node files are light but cannot hold a worker: both workers eat
a block of them, and the heavy worker then starts its own next heavy.

With 24.0 s of node work against 24.7 s in the heavy files — before any safety
margin — there is not enough light time to cover every heavy file. That is a
property of this suite, not of the sequencer, and it is why no two-worker
configuration ships. The measured 2× is recorded here rather than bought with
a transient that crosses the host's memory ceiling.

### Constraining the worker heap: measured, and a no-op on Bun

The one deterministic lever left is to cap each fork's heap so that two
workers plus the parent provably cannot exceed the budget. The measured split
at the peak is ~225 MiB for the parent and ~425 + 392 MiB for the two workers,
which leaves ~330 MiB per worker inside 887 MiB. `poolOptions.forks.execArgv`
was swept at 256, 320 and 384 MB:

| `--max-old-space-size` per fork | Wall | Peak RSS | Result |
|---|---:|---:|---|
| 256 MB | 53.8 s | 911 MiB | 5 396 tests pass |
| 320 MB | 55.1 s | 753 MiB | 5 396 tests pass |
| 384 MB | 53.3 s | 868 MiB | 5 396 tests pass |

No cap moved the distribution, and 256 MB did not OOM a suite whose worker
alone measures ~400 MiB. That is the proof the flag never reaches a heap:
**Bun is JSC, and it ignores `--max-old-space-size`**, exactly as the memory
controls above record for `NODE_OPTIONS`. There is no per-worker V8-style heap
knob to set, so the scheduler is the only lever — and it produced 753 and
1 042 MiB a minute apart. The gate stays single-process.

`next.config.ts` disables `turbopackFileSystemCacheForBuild` only for e2e builds.
There is no warm `.next/cache` in a fresh CI container, and the persistent cache
kept its snapshot resident: a cold build measured **2.87 GiB peak RSS** with it
and **2.45 GiB** without it, at the same ~12 s wall clock. `experimental.cpus: 1`
still serialises prerender, and the minifier stays on so the browser suite still
tests a minified bundle. Production builds keep the cache and the minifier.

### Historical: why the old fleet could not use `ubuntu-latest`

Delivery was self-hosted-only in this period and is self-hosted again, now on
ghrunner's shared ephemeral pool with `ram-4g` memory classes instead of the
single-slot 1 GiB containers described here. The e2e controls below were
written for those containers; they remain the current e2e build contract
because they bound a wedged prerender and keep the browser suite deterministic.
1. **Single-worker Next.js builds**: `next.config.ts` sets `experimental.cpus: 1` during `NEXT_E2E_BUILD`
   so page collection and static generation run sequentially with one worker rather than spawning one
   build worker per host CPU the container does not have.
2. **Extended static page timeout**: `staticPageGenerationTimeout: 180` in `next.config.ts` prevents
   Next.js from failing prerender passes after the default 60 seconds and triggering 3-attempt retry spirals.
3. **Single-worker Playwright**: Playwright runs with `--workers=1` in CI, preventing multiple Chromium
   browser processes from fighting against the Next.js server for RAM.

`NODE_OPTIONS` is not one of these controls. Bun ignores
`--max-old-space-size`, and the old V8 heap caps were removed when the pipeline
moved to Bun. `experimental.cpus: 1` and `--workers=1` are the levers that
actually bound the working set.

## Historical: where the fleet came from

Self-hosted runners for this organisation are not hand-registered. They are
provisioned by **`ghrunner`**, a fleet manager that runs as rootless Podman +
Quadlet units on a single x86_64 VPS behind Tailscale. A repository is served when
it has an `instances/<id>.env` declaring its `REPO_URL`; an organisation can also
be served org-wide from `org/*.env`.

This repository's instance is `instances/indivisiblefairoaks.env`, and its
runner registers as **`indivisiblefairoaks-runner-1`** — deliberately *not* the
name `personal-organicnz`, which is the Apple-silicon Mac. The collision matters;
see below.

The fleet ships a coverage auditor that answers the served-or-not question
directly:

```bash
cd ../ghrunner
cargo run -q -p fleet-coverage -- --root .
```

### Measured runner health

The health exporter is not a host-wide port. Each pool host runs a rootless
`ghrunner-health` sidecar on the private `ghrunner-pool` network, fed every
minute by `fleet-pool --host-health`. CI probes it from inside the runner job
at `http://ghrunner-health:9100`; ops probes the same exporter through SSH to
the host's loopback publish:

```bash
bash scripts/check-runners.sh
# or one host:
ssh ghrunner-2 'curl -sS http://127.0.0.1:9100'
```

The `100.x:9100` tailnet path is intentionally closed. The sidecar publishes
only to `127.0.0.1:9100` and listens inside the rootless network; do not replace
that with a public listener. The host publisher uses the pool service's existing
`GH_TOKEN` to list this repository's registered pool runners, so CI does not
need a second admin PAT; the workflow waits for its own just-registered runner
to appear in the published registry before it treats the list as complete. Install or repair one host with:

```bash
scp -r scripts/runner-health ghrunner-2:/tmp/runner-health
ssh ghrunner-2 'XDG_RUNTIME_DIR=/run/user/$(id -u) bash /tmp/runner-health/install.sh'
```

`Runner Health` fails if the runner API is unreadable, if any registered pool
runner is offline or unmapped, or if the exporter on a registered runner does
not answer with a fresh `200` and its own slot name. It also publishes the
pool's `POOL_EXPECTED_SLOTS` in the same private status and prints an
`Expected slot | Registered at discovery` table.

Pool runners are ephemeral, so an expected slot with no registered runner at
discovery is **idle**, not a failure: discovery adds that slot's `pool-<slot>`
label to the probe matrix, the host's on-demand runner starts for the probe,
and the probe must pass. A registered runner that is already **busy** is in use
by another job; discovery records it as `yes (busy; probe deferred)` and does
not queue a probe behind it, because GitHub's job timeout starts only when a
job starts. A probe job that stays queued means its slot did not accept work —
the same queued signal as a self-hosted CI job on that slot.

The discovery runner itself is the one narrow status exception: an ephemeral
runner can read `offline` in the runner API while it is executing the discovery
job, which is impossible. Discovery treats only that runner as online for the
matrix and says so in a warning; every other offline registered runner still
fails, and the forced/registered probe remains the health verdict. Discovery
also probes its own exporter and records a `HEALTHY ...
source=discovery_self_probe` notice, then excludes that runner from the matrix.
The remaining probes have a five-minute job timeout and run only `curl`, so a
failure is the exporter, not a build step.

For a deterministic diagnostic run, `workflow_dispatch` accepts
`check_runner` (pin discovery to one pool label, e.g. `pool-backend`) and
`force_probe_labels` (comma-separated pool labels to add to the probe matrix
even when not registered at discovery). The forced labels are validated as
`pool-*`, a forced probe starts its host's on-demand runner, and a manual force
also probes a slot that is registered busy. This is how the unhealthy-run
verification exercises a deliberately broken exporter without opening any port
or stopping the service.

The explicit boolean `allow_unverified_slots=true` remains the escape hatch for
an intentional partial check: an expected slot that still cannot be reconciled
(reported as `expected_missing`) gets a warning and step-summary line instead of
failing discovery, but is never reported as healthy.

## Historical: why it looked like nothing could ever run

Five separate defects stacked, and each one on its own looked like a healthy
system. This is the record, because the failure mode is what generalises.

1. **A `runs-on` selector that matches nothing does not error.** The job waits
   indefinitely. There is no error to notice.
2. **`concurrency: cancel-in-progress: true` cancelled the previous run** as the
   next push landed, so the queue never visibly grew past one entry. The run
   history read as a calm series of `cancelled` runs. Production pushes now use
   a per-run group; PR runs still cancel their predecessors.
3. **A merged PR shows a green tick from the hosted platform, `GitGuardian` and `CodeRabbit`**,
   which are separate checks that do run. So a PR looks healthy.

A green tick that means *no job started* is the most dangerous kind of fake
control, because it is indistinguishable from passing. The same rule as
`ChoirAudioPlayer`'s progress bar and the featured image that no public route
rendered.

Once a runner *was* deployed, four more defects hid behind that first one, and
each only became visible after the previous was fixed:

4. **An unrelated empty organisation blocked every runner on the host.**
   `ghrunner`'s deploy refuses to install anything unless it can register in
   *every* declared org, and `RUNNER_ACCESS_TOKEN` had no access to an org with
   zero repositories. One empty org meant no personal runner started, on any
   repository. A shared-fleet gate failing closed is correct; failing closed on
   something irrelevant is not.
5. **Two runners claimed one name.** The VPS runner and the Mac both registered
   as `personal-organicnz` in the same repository, so the broker answered
   `HTTP 409: A session for this runner already exists` — while the runner still
   reported `status=online`, which is why it looked healthy while doing nothing.
   Fixed by declaring `RUNNER_NAME=indivisiblefairoaks-runner-1`.
6. **Checkout died at its first `git` call.** git's dubious-ownership guard
   (CVE-2022-24765) refuses a repository owned by a different uid and reports it
   as `fatal: --local can only be used inside a git repository`. The job
   workspace is owned by uid 1001 and the job's `git` can run as root, so every
   checkout failed with an empty workspace and no fetch.
7. **The runner user had no `HOME` of its own.** The privilege drop switched uid
   without touching the environment, leaving uid 1001 with `HOME=/root`, mode
   0700. That surfaced as `EACCES: permission denied, stat '/root/.gitconfig'`
   *after* (6) was fixed, so it presented as a second, unrelated checkout
   failure.

A fifth fleet-side defect — the installer's prune deleting the Podman network
file on every install, so no runner could start after any deploy — is fixed in
`ghrunner` as well. The pattern across all of them: **each fix exposed the next
defect, and none of them was visible from the run list.** Defects 6 and 7 in
particular would both have been diagnosed as "checkout is broken" from the logs
alone, and neither was checkout.

**A green runner list is not evidence that a job can run**, in either direction.
The only reliable questions are the ones below.

## How to check whether CI can actually run

Do not read the run list. A queued job and an unservable selector look identical
there. Ask:

```bash
# 1. What runners exist, with which labels?
gh api repos/organicnz/indivisiblefairoaks/actions/runners \
  -q '.runners[] | {name, status, busy, labels: [.labels[].name]}'

# 2. Does the fleet intend to serve this repository?
cd ../ghrunner && cargo run -q -p fleet-coverage -- --root .
```

For **delivery**, the pool is the path. Pool runners are ephemeral, so an empty
registered-runner list between jobs is normal; a job that stays `queued` while
the coverage auditor reports the repository served is the case to investigate.
For **Runner Health**, the list matters while it runs: if (1) is empty and the
health workflow itself is queued, it cannot open its outage issue; if (2)
reports `UNSERVED`, no pool host is configured to serve this repository.

Two more checks worth doing, because both have produced failures here that the run
list summarised as a single red job:

```bash
# 3. Is the fleet's own support unit installed? A missing one is not visible
#    in any run list; it shows up only as a runner that will not start.
ssh <host> systemctl --user is-active ghrunner-network.service

# 4. Is the job failing, or failing to start? These have different fixes.
gh run view <id> --log-failed | tail -40

# 5. Did it fail at "Set up job", with no checked-out files and no test output?
#    That is the runner's filesystem, not the repository — see below.
gh run view <id> --json jobs --jq '.jobs[] | "\(.name) \(.conclusion)"'
```

## Historical: "`Set up job`" failures on the fleet

A distinct, recurring fault that the run list summarises as one red job and that
`--log-failed` reports as a single annotation:

```
Set up job  ##[error]Access to the path
'/tmp/runner/_PipelineMapping/organicnz/indivisiblefairoaks/PipelineFolder.json'
is denied.
```

**What it is.** GitHub Actions writes a per-pipeline mapping directory during job
setup, before `actions/checkout` runs. When that directory exists but is owned by
a *different UID* than the account the runner service runs as, the runner cannot
write it and the job dies at setup. It happens when a runner was first started
as a different user, or after an OS upgrade remapped UIDs.

**Why it is worth its own section.** It is easily mistaken for three other
things, and each has a different fix:

| It looks like | Why that reading is wrong |
|---|---|
| our code is broken | nothing was checked out; not one line of the repo ran |
| the runner label selector is wrong | the runner *was* selected and *did* start |
| the cgroup killed the job | that produces a 10-minute run with no failed step; this fails in ~4 s |

**Confirm which runner took it** — the fix is per-host, so you need to know
before touching anything:

```bash
gh api repos/:owner/:repo/actions/jobs/<job-id> --jq '.runner_name'
```

**Then, on that host** (not from a checkout of this repository — this is why an
agent with only repo access cannot fix it):

```bash
# 1. Stop the runner service.
#    macOS (runsvc.sh / the launchd unit) and Linux (systemd --user) differ;
#    use whatever starts it there.

# 2. Clear the stale mapping and hand the tree back to the runner's own user.
#    Substitute the account the runner runs as — `$USER` is usually right.
sudo rm -rf /tmp/runner/_PipelineMapping
sudo chown -R "$USER:$USER" /tmp/runner

# 3. Restart it and confirm it re-registers.
# 4. Confirm from here — this is the check that matters:
gh api repos/:owner/:repo/actions/runners \
  -q '.runners[] | "\(.name) \(.status)"'
```

Clearing the whole `/tmp/runner/_work` is occasionally needed as well, but it
discards the job cache and costs a full reinstall on the next run. Start with
`_PipelineMapping` alone.

**Seen on 2026-10-05/06** on `personal-organicnz` (`personal-p08`), taking every
job handed to it while `indivisiblefairoaks-runner-1` was simultaneously
`offline` — so the branch could not run at all, and no commit could be validated
in CI. Both runners must be healthy; see `docs/ci-separation-plan.md` §4 for why
this stays invisible until a run is expected to have happened.

## Historical: the host was the ceiling

The runner is a **887 MiB / 2 vCPU** VPS. When it is up, jobs are dispatched and
start, and the typecheck then dies:

```
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
bunx tsc --noEmit  →  Aborted (core dumped)
```

The abort is Node's *own* default cap, not the machine's: on a host this size V8
gives the old space roughly 448 MB. Measured, `bunx tsc --noEmit` over this
program (~295 files, `skipLibCheck` on) peaks at **~598 MB RSS in ~1.4 s** — so
the default cap is genuinely too small. The instance already declares the
headroom to fix that — `MEMORY=1024M` plus **`MEMORY_SWAP=4096M`** (backed by 6.0 GiB host swap) — so the lint
job now caps the heap explicitly:

```yaml
# .github/workflows/ci.yml — the lint job only
env:
  NODE_OPTIONS: --max-old-space-size=768
```

It is scoped to that one job on purpose. A workflow-level `NODE_OPTIONS` would
also raise the ceiling for `bun install`, `vitest` and the Next build, which have
their own memory profiles and share one 887 MB machine.

> **Superseded 2026-10-20 — the fault itself is gone.** The type check is
> `bun check` now, not `bunx tsc --noEmit`. `bun check` reads the same
> tsconfig and reports the same errors, and it peaks at **466 MB against
> tsc's 1.03 GB** while finishing in about a third of a second instead of
> 12.1 — which is what took this job off the 887 MB host's critical path.
> The `NODE_OPTIONS` block was removed with the checker, because a cap on a
> heap the job no longer has is noise that reads like a safety rail.
>
> The measurements above describe a V8 pipeline. They are kept because the
> *shape* of the fault is the point: a job that reports a timeout is not the
> same as a job that reports a defect, and killing a correct job's wall clock
> is how a real regression gets through.

### Two faults, and they are not the same fault

On 2026-10-03 the runner was brought back and the pipeline was observed for the
first time. Caching bun's dependency cache then moved the failure from "install
never finishes" to "the build is killed", and each step has been measured:

| Symptom | Cause | Status |
|---|---|---|
| Every workflow `queued`, nothing starts | `ghrunner` podman network `ghrunner` was absent; every `podman run --network=ghrunner` exited 125 (`network not found`) until the service was restarted | **Fixed** — `systemctl --user restart ghrunner-personal-indivisiblefairoaks.service` |
| `bun install` never returns; job dies at 20 min | Every ephemeral container refetched the whole tree — ~13 min cold, before any verification ran | **Fixed** by caching `~/.bun/install/cache`: **30 s** warm |
| `tsc` aborts, `Reached heap limit` (exit 134) | Node's ~448 MB default cap < 598 MB measured peak | **Fixed** by the 768 MB cap |
| `bun run build` killed, exit 137 | The cgroup OOM-killer: SIGKILL once RSS passes the container's total `MEMORY + MEMORY_SWAP` ceiling. V8 grows the heap rather than collecting | **Partly fixable** — see below |
| Lint passes sometimes, cancelled other times | `tsc` takes 8m28s here against **1.4 s** locally. The host runs at load ~12 on 2 vCPU | **Wall clock fixed** (15 → 25 → 120 min); the load itself is not — shared, undersized host |
| Queue never drains | One runner for all four workflows, five jobs per run; main and every open PR compete for it. Superseded PR runs cancel, while main runs now queue independently instead of cancelling each other | **Partly fixed** — production runs finish; cancel superseded PR runs manually if the queue is long |

### What a passing run costs

Measured on the first run to clear lint and test (2026-10-03):

| Step | Lint & Types | Tests & Coverage |
|---|---|---|
| `checkout` | 22 s | 4 s |
| `setup-bun` | 9 s | 11 s |
| `Cache bun dependencies` | 39 s | 1 s |
| `Install dependencies` | **30 s** (hit) | 6m45s (miss — seeds the cache) |
| `biome` + `oxlint` | 3 s | — |
| **`tsc --noEmit`** | **8m28s** | — |
| verification | — | 1m49s |
| **total** | **10m21s** | **10m10s** |

Two numbers carry the argument. The cache took `bun install` from ~13 minutes to
**30 seconds**, which is what made any of this reachable. And `tsc` takes **8m28s
on the runner against 1.4 s on a workstation** — roughly 360× — which is what
makes this job's wall clock the binding constraint rather than the code.

> **This row is history.** The type check is now `bun check` — Bun's built-in
> type checker, a typescript-go port — and it is a different shape of problem
> entirely: **0.3 s against 12.1 s** on a workstation, and **466 MB peak against
> tsc's 1.03 GB**, which is what matters on a 1024 MiB runner. It was verified
> equivalent to `tsc --noEmit` on the clean tree and on seven injected type
> errors (TS2554, TS2339, TS7006, TS2322 ×2, TS18047) across `.ts`, `.tsx`, a
> path-aliased import and a spec file, with identical error codes, messages
> and positions. The 8m28s row above is the *reason* the swap was worth
> making, and the 1 GiB ceiling it produced is the reason the runner's memory
> contract is not the binding constraint on this job any more.
>
> The runner still needs its memory headroom for the **build**, which is a
> different job (`build-e2e-build`) and does not type-check — e2e builds set
> `typescript.ignoreBuildErrors`. See `AGENTS.md` for the current contract.

**That ceiling was wrong, and it was wrong in the direction that hides a pass.**
The job ran `timeout-minutes: 15` while this table measures a *passing* job at
10m21s. Setup costs ~2 min, so `tsc` had ~13 min — and on 2026-10-04 it was
**still running at 13m25s** and was killed. Two runs, `37233487021` (20:48Z) and
`37240597987` (22:36Z), both ended `cancelled` at exactly 15 minutes with
`oxlint` reporting **0 warnings and 0 errors** and `tsc` mid-flight. The job's own
step log shows the split plainly:

| | Lint & Types, 2026-10-04T20:48Z |
|---|---|
| job start → `oxlint` done | 1m58s (checkout, bun, cache hit, install, biome, oxlint) |
| **`tsc --noEmit`** | started 21:19:28Z, **still running at 21:32:53Z** when killed |

So the honest reading of this table is not "lint passes when the host is quiet" —
it is that a 15-minute ceiling cannot distinguish a slow pass from a slow failure,
and it picked the wrong answer twice. The ceiling is now **120 minutes**, which fits
that `tsc` case and still fails fast on a real error, because biome and oxlint
finish in seconds and run first.

**120 minutes is necessary and not sufficient.** The ceiling was raised on the
strength of the `tsc` measurement above, and then the run that carried the change
(`37245233357`, 25m24s) failed somewhere else entirely:

```
23:59:29Z  Cache hit for: bun-gmoqYqdUbaYsI0KujeXt7Zg/p0I=
00:23:59Z  Install dependencies   ##[error]The operation was canceled.
```

It never reached `tsc`. **`bun install` took 24m30s with a warm cache** — the same
step that took ~40 s in the run above, minutes earlier, on the same cache key. So
the step that times out is not fixed:

| Run | `bun install` | reached `tsc`? |
|---|---|---|
| `37233487021` 21:18Z | ~40 s | yes — killed 13m25s in |
| `37245233357` 23:59Z | **24m30s, killed** | **never** |

Forty seconds versus twenty-four and a half minutes, same step, same cache-hit
state, is not a slow dependency tree. It is a container thrashing against
`Memory=1024M` on a host with 887 MiB of RAM and load ~12. `Tests & Coverage` on
that same run finished its own `bun install` and **passed in 3m29s**, minutes later
— which is the contention observed rather than inferred.

So `Lint & Types` on this host is intermittent for two different reasons, and only
one of them lives in this repository. No ceiling value fixes the other.

That ratio is the whole problem. Nothing in this repository causes a 360× slowdown;
it is swap. The host has 887 MiB of RAM against 2047 MiB of swap, and it is
shared — load average 11.87 on 2 vCPU with 7 MiB free was observed mid-run.

### The build needs ~2.2 GB and a floor of 768 MB — measured, not guessed

`next build` peaks at **~1.8 GB RSS on every configuration tried**, which is the
whole reason exit 137 appears. Measured on a workstation, peak RSS and outcome for
each heap cap (before the Sentry integration landed):

| `--max-old-space-size` | Outcome | Peak RSS |
|---|---|---|
| 512 MB | ❌ fails during type check | — |
| 640 MB | ❌ fails during type check | 1795 MB |
| 704 MB | ❌ fails during type check | 1852 MB |
| **768 MB** | ✅ succeeds | 1816 MB |
| uncapped | ✅ succeeds | 1807 MB |

The Sentry plugin adds roughly 300–500 MB on top — 2122 and 2310 MB across two
runs, both exiting 0. That moves the peak from "under the 2048 MB container
ceiling with swap to spare" to over it, so the self-hosted build's margin, such
as it was, is gone. Local builds are unaffected; only the 887 MB host ever
needed that margin.

Two things follow, and the first one is the useful one.

**768 MB is a floor, not a preference.** Below it the build does not merely run
slowly — it fails inside `next build`'s own type-check phase. That makes the cap
load-bearing in a way the lint job's is not.

**The cap barely moves peak RSS, and `cpus: 1` does not move it at all.** Peak
stays ~1.8 GB whether the heap is capped at 768 MB or uncapped, and
`experimental.cpus: 1` measured 1813 MB. The reason is that `next build` spawns
worker processes for static generation, so `NODE_OPTIONS` caps each one separately
and total RSS is their sum. Anyone expecting a heap cap to bring this under
`MEMORY=1024M` is wrong by 800 MB.

> **Superseded 2026-10-20 — the cap is inert, and `cpus: 1` is the control
> that survived.** The build runs on Bun, which ignores `NODE_OPTIONS`, so the
> 768 MB / 512 MB rows above measured a knob that was already disconnected.
> `experimental.cpus: 1` was always the real lever, and it still is: one
> worker prerenders every page in sequence instead of one worker per host CPU
> the container does not have.
>
> If the container ever becomes the binding constraint again, the Bun-native
> lever is `--smol` (more frequent GC, less resident memory) — and it should
> be **measured** before it is enabled, because it trades wall clock for
> footprint, and the point of the table above is that the obvious knob was
> never the one doing the work.
>
> **It has now been measured, and it is not the lever.** Three runs each, peak
> resident set size of `bun --bun next build` against
> `bun --smol --bun next build` on the same machine:
>
> | | run 1 | run 2 | run 3 |
> |---|---|---|---|
> | plain | 1388 MiB | 1846 MiB | 1192 MiB |
> | `--smol` | 1487 MiB | 1561 MiB | 1216 MiB |
>
> The distributions overlap completely — the same command measured 1.19 GiB
> and 1.85 GiB on different runs — so `--smol` did not move the footprint
> beyond run-to-run variance, and its effect on wall clock was lost in the
> same noise. The build's memory profile is dominated by something other than
> GC pressure, so a smaller heap does not help. `experimental.cpus: 1`
> remains the lever that does.
>
> Worth knowing in the other direction: the build's peak RSS is 1.2–1.8 GiB,
> which is *above* the 1024 MiB container ceiling. The job passes because the
> cgroup counts the whole tree against 1 GiB with swap behind it, and because
> `experimental.cpus: 1` keeps the working set serial. A runner with less
> headroom would need a different build strategy, not a different GC setting.

**So it fits, but only just, and only alone.** The container ceiling is
`--memory=1024M --memory-swap 2048M` — 1024 MB of RAM plus up to 1024 MB of swap,
2048 MB total. The build's 1816 MB peak is under that, so it *can* complete, but
it needs the host to lend roughly 800 MB of swap. With a neighbour runner up there
is no swap to lend, and the kernel kills the process. That is the exit 137.

This is also the trap in measuring a peak RSS: a **failed** build still reports one.
The 512 MB row looked like a 1738 MB win until the exit code was checked, at which
point it was a build that did not finish. Any memory figure here is only meaningful
alongside whether the build exited 0.

### Why it is contention, and why the results look random

The host is oversubscribed *by design*. `ghrunner` runs on-demand runners under a
`MAX_CONCURRENT_RUNNERS` ceiling, and its capacity gate asks whether the
**concurrent peak** fits rather than the sum of every declared ceiling — here
`2 × 1024 MB = 2048 ≤ 2422 MB` (RAM + swap), which passes. So two runner
containers are meant to be up at once, each capped at 1024 MB, on **887 MiB of
actual RAM**. Six repositories declare instances on this host.

That is the whole explanation for the coin-flip. `tsc` needs ~598 MB RSS by
itself, so it fits when this repository's runner has the machine largely to
itself and does not when a neighbour's container comes up. Both states were
observed on the same commit with the same configuration:

| Host state | Result |
|---|---|
| load 0.73, 590 MB available, this runner alone | `Lint & Types` ✅ 10m21s |
| load 11.87, 7 MB free, a `foodshareclub` runner starting | `Lint & Types` ❌ |
| load 5.90, lint ✅ — then every job cancelled by the next push | — |

Nothing in this repository can fix that. Every lever is outside it:

- **Resize the host.** 887 MiB / 2 vCPU, and per the fleet's own notes a Standard D
  family VPS with **0 vCPU quota** — so it cannot be scaled up in place.
- **Give this repository a dedicated runner**, so a 598 MB typecheck is not
  competing with a neighbour's container for the same 887 MiB.
- **Drop `MAX_CONCURRENT_RUNNERS` to 1.** Trades fleet throughput for the guarantee
  that whatever is running has the machine to itself.

Until one of those happens, expect `Lint & Types` to pass intermittently and
`Tests & Coverage` to pass reliably — it is the lighter job and tolerates sharing.

**This was the old cancellation policy.** The third row above was self-inflicted:
a docs commit landed while the run testing the build cap was executing, the new
push joined the same `ci-refs/heads/main` concurrency group, and
`cancel-in-progress: true` killed all five jobs of the run in flight — including
the one that would have answered the open question. Production pushes now use a
per-run concurrency group and queue instead of cancelling; PR runs still cancel
their predecessors.

### Do not read `cancelled` as `failed`

- **`cancelled`** — the ephemeral container hit its ~20-minute wall clock, or the
  cgroup removed the process. The host ran out of room. Nothing is wrong with the
  code.
- **exit 137** — `128+9`, SIGKILL from the OOM-killer. A memory ceiling, not a
  configuration fault.
- **exit 134** — V8 asserting its own heap ceiling. That one *is* configuration,
  and the lint job now fixes it.

These three look identical in a run list and have three different fixes.
`Build` was historically unproven due to swap limits, but is now proven:
with 6.0 GiB host swap, `MEMORY_SWAP=4096M`, local font self-hosting, and
`.next/cache` build caching, `Next.js Build` completes reliably in ~5 minutes
warm (~21m cold) with zero OOM events, unblocking the downstream E2E suite.

### Draining the queue by hand

`concurrency` is now split by event. Pull-request runs use their branch ref as
the group and still cancel a previous run on the same PR. Production pushes use a
unique run-id group, so a new push no longer cancels a run already testing an
earlier commit. Main and every open PR still queue against the same single
runner, and the runner works them oldest-first.

If the queue is long, cancel superseded **pull-request** runs only; never cancel
a main run you are waiting on:

```bash
gh run list --limit 10 --json databaseId,status,event,headBranch \
  -q '.[] | "\(.databaseId) \(.status) \(.event) \(.headBranch)"'
gh run cancel <id>            # only for superseded PR runs
```

This buys time; it does not make a run succeed. A `cancelled` job can still mean
the box ran out of room, so check the logs before treating it as a code failure.

So the honest current state is: **lint, unit tests, migration history,
and Next.js production build pass consistently in CI.** The 120-minute ceiling
makes lint's verdict *reliable*, while the 6.0 GiB swap headroom and runner image
tooling allow the full Next.js build and E2E browser tests to execute on-host.

## What this means for the delivery gates

The local gates are real and remain the fastest complete signal. Production
`main` runs now use per-run concurrency groups, so a run that starts can finish
instead of being cancelled by the next push; the shared pool can still make the
queue long when other repositories are busy.

| Gate | Command |
|---|---|
| 42 pre-commit guards | lefthook, on `git commit` |
| documentation claims | `bun scripts/check-doc-claims.mjs` — guards, baseline, spec counts |
| suppression ratchet | pre-push, baseline 31 |
| lint | `bun run lint:check` |
| workflow security | `bun run check:workflows` — pinned zizmor, offline |
| workflow hygiene | `bun scripts/check-workflow-hygiene.mjs` — job timeouts, token scope, cron overlap |
| unit + coverage | `bun run test:coverage` — full suite, per-file thresholds |
| types | `bun --bun tsrs --noEmit` |
| e2e build (pre-push) | `NEXT_E2E_BUILD=true bun run build` — the production build is `bun run build` without the flag |
| peer deps | `bun scripts/check-peer-deps.mjs --all` |
| e2e | `bun node_modules/@playwright/test/cli.js test --workers=1` — 200 specs |

A merge is only as trustworthy as the last full local run, so run all of them
before merging anything that CI would otherwise have gated.

The unit-test count is deliberately absent from this table. It moved four times in
as many rounds, and the obvious cheap source of truth cannot reproduce it:
`vitest list` enumerates 884 tests while `vitest run` executes 997, the difference
being `it.each` expansion the listing does not perform. A figure nothing checks is
a figure that will be wrong. `scripts/check-doc-claims.mjs` verifies the claims
that *can* be re-derived — guard count, baseline, `lefthook.yml` length, spec
total and both coverage floors — and records why this one is not among them.

## Migrations and Edge Functions ship through `supabase.yml`

`supabase.yml` is the only delivery path, and it applies to production. Its own
header says so ("ALL Supabase-project delivery … lives HERE"), and it did push
migrations to the hosted project at 20:56 on 2026-10-04. **An earlier revision of
this file claimed the opposite** — that deployment is done by hand "rather than by
`supabase.yml`" — which is the same class of error as a `CHECK` constraint that
disagrees with the code that writes it: a confident instruction that sends the next
agent somewhere the pipeline has already been.

A push touching `supabase/**` is the trigger (`paths:` at the top of the workflow),
so the fix and the deploy are one action, not two. `workflow_dispatch` exists for a
redeploy after a rotation. Three jobs report independently, and that independence is
deliberate — `verify` needs `deploy`, `migrate` does not:

| Job | Does | On failure |
|---|---|---|
| `Deploy edge functions` | `deno check` first, then all 8 deploys, then asserts required secrets exist in the hosted project | nothing shipped; the type/secret error is in the log |
| `Push database migrations` | route select → dry-run → `db push` → `apply-migrations.mjs` as the authoritative converger | schema may already be ahead of the code — check before re-running |
| `Verify live edge functions` | probes every deployed route for its expected status | a 404 means not deployed; a 200 where a 401 is expected is worse |

The ordering matters when a run fails partway, which is exactly what happened on
2026-10-04: `migrate` **succeeded** and `deploy` failed on a type error, so
production schema moved while the function did not.

`deno check --node-modules-dir=auto supabase/functions/*/index.ts` is the gate that
caught it, and it was the *only* one — nothing local ran it, which is why it reached
`main` through four merges while the runner was offline. `bun run typecheck:edge`
and the `edge-typecheck` pre-commit guard now run the same check locally.

`apply-migrations.mjs` and the CLI dry-run remain the right tools for inspecting
state, and this is the record of how the two CHECK constraints were verified live by
attempting the insert they exist to forbid:

```bash
supabase db push --linked --dry-run     # always first
supabase db push --linked --yes
supabase functions deploy <name> --project-ref <project-ref>
```

`20260930120000_crm_and_content_safety.sql` and
`20260930140000_broadcast_draft_updated_at.sql` were applied this way on
2026-09-30, and the `crm_broadcasts_test_only_needs_recipient` CHECK was then
verified live by attempting the insert it exists to forbid:

```
23514  new row for relation "crm_broadcasts" violates check constraint
       "crm_broadcasts_test_only_needs_recipient"
```

That is a stronger guarantee than any unit test, and it is the shape of evidence
to aim for when the pipeline cannot run.

## Build memory and cache controls

The old fleet's host was ~887 MiB RAM with ~6 GiB swap, and each container was
capped at 1024 MiB with 4096 MiB swap and 1.5 CPU; heavy jobs now run on the
`ram-4g` tier (`pool-backend`, 24 GiB). The controls are Bun-native and remain
the e2e build contract:

1. **`NODE_OPTIONS` is not a memory control.** Bun ignores
   `--max-old-space-size` (measured on 1.4.4, the heap limit is ~48 MB whether
   the value is 768, 1280, 3584, or absent). Do not reintroduce the old V8 caps;
   they read as safety rails over a heap that no longer exists.
2. **Serial prerender.** `experimental.cpus: 1` during `NEXT_E2E_BUILD` makes
   page collection and static generation sequential for a deterministic e2e
   bundle. `staticPageGenerationTimeout: 180` keeps a slow prerender from
   entering the default-60s retry spiral.
3. **Split build and test.** `build-e2e-build` (40-minute ceiling) builds and
   uploads a compressed `.next` artifact without `.next/cache`;
   `build-e2e-test` (20-minute ceiling) restores it on a fresh pool runner and
   runs the suite with `--workers=1`. `build-e2e` is the stable aggregate check.
4. **E2E-only build switches.** The throwaway bundle sets
   `typescript.ignoreBuildErrors: true` (types are gated separately), disables
   compression, and disables `turbopackFileSystemCacheForBuild` (no warm cache
   exists in a fresh container). Production keeps all three.
5. **Prerender slug pruning.** In `NEXT_E2E_BUILD`, `getAllProductSlugs()` and
   `getAllPublishedSlugs()` return a few fixture routes instead of the full
   catalog and CMS set; `dynamicParams = true` still serves unprerendered routes
   at runtime. This drops the e2e prerender set to ~20 routes. In
   `NEXT_E2E_BUILD`, `/news` adds two fixture stories and `getPublishedContent()`
   serves their fixture articles, so archive-card browser tests cover the lead story
   and a grid card on real markup; production pages and feeds never receive them.
6. **E2E gallery fixtures.** `src/lib/e2e-image-loader.ts` resolves remote
   gallery media through local `public/images/gallery` fixtures, so the browser
   suite does not wait on a slow Supabase Storage fetch. Production keeps Next's
   default loader and the real media.
7. **Caches are hosted-only.** `actions/cache` steps are guarded on
   `runner.environment == 'github-hosted'`; pool runners are ephemeral and have
   no persistent volume, so each job downloads browsers and installs packages
   fresh. On a hosted fallback, keys include `runner.os`, `runner.arch` and
   `bun.lock`. The e2e artifact deliberately excludes `.next/cache`.
8. **Playwright timeouts.** CI uses `--workers=1`; tests that iterate over 8+
   viewport sizes (for example `header-fit.spec.ts`) declare `test.slow()` so
   serial execution does not hit the standard 60-second timeout.

