# Workflow security

> The `.github/workflows` directory is executable infrastructure: a workflow can
> be made to run text a pull request controls, it can be shaped so that a
> wedged job holds a runner for six hours, and it can name a job, step or
> runner that does not exist. This page is the three gates that watch it, the
> findings the security gate fixed, and the one way to silence it.

## The gate

```bash
bun run check:workflows
```

`scripts/check-workflows-security.mjs` runs [zizmor](https://docs.zizmor.sh/),
the static analyser for GitHub Actions, over `.github/workflows`. It runs in the
`Lint & Types` job after the workflow YAML/action-pinning check, and it is
blocking.

It is deliberately not a marketplace action:

- **Pinned.** zizmor is `1.33.1`, and each platform's release archive is checked
  against a SHA-256 recorded in the script. Bumping the version means replacing
  all four digests in the same commit.
- **No Python, no container.** The release binary is downloaded from zizmor's
  own GitHub release and extracted with `tar`. The action wrapper needs
  `python3` and `pip`; the gate must not add a second provisioning dependency
  for a job that already has a native release asset.
- **Offline.** Online audits need a GitHub token and the API. The same command
  then means different things on a developer's workstation and on a CI runner. The
  offline rule set covers template injection, dangerous triggers, excessive
  permissions, credential persistence, cache poisoning and unpinned refs, which
  is the surface this repository actually has.
- **Inline suppressions only.** zizmor would auto-discover a repository-root
  `zizmor.yml`, which can disable a whole rule and never appears in a workflow
  diff. The gate passes `--no-config` (inline comments still apply) and refuses
  to run if any of the four discovery paths exists, so a config file cannot
  silently take effect. A bare `# zizmor: ignore[rule]` is rejected; the reason
  is mandatory, not a style note.
- **Fail-closed on provisioning.** If the archive cannot be fetched or does not
  match its digest, the step fails. A security gate that reports green because
  it could not obtain its analyser is a control that measures nothing.

The **archive** is cached under the system temp directory for the life of the
job, so the normal case downloads once. It is re-hashed on every use, and it is
extracted into a fresh temporary directory whose binary is deleted after the
audit. A cached executable is never trusted: one that merely prints the right
version string would otherwise let the gate report a clean audit it never ran.
The download itself is bounded at 30 seconds and retried three times; a
persistent failure still fails the step.

Both workflow security gates obtain their analyser through
`scripts/pinned-release-binary.mjs`. That helper owns platform selection, the
cache, digest verification, extraction and the version probe; each gate still
owns its version, asset names and per-platform digests, so a pin bump is
reviewed beside the rules it affects. The helper's fail-closed paths — unknown
platform, missing or malformed digest, and a downloaded archive whose bytes do
not match the pin — are exercised by
`scripts/__tests__/pinned-release-binary.test.mjs`.

The `Change scope` job treats `scripts/` as runtime, so a change to this gate
runs the job that exercises it. `ci-gate-wiring.test.ts` pins that contract.

## The semantic gate: actionlint

```bash
bun run check:actions
```

YAML parsing and SHA-pinning say the file is well formed. zizmor says it cannot
be made to execute pull-request text. Neither says the workflow **resolves**.
`needs:` can name a job that does not exist, `steps.<id>` can name no step, a
runner label can be misspelled or retired, an event filter can be invalid, and
an expression can be malformed — all while every existing gate stays green.
GitHub then rejects the workflow only when it is triggered, which is worst for
the scheduled and ops workflows that nobody watches.

`scripts/check-actions-semantics.mjs` runs [actionlint](https://github.com/rhysd/actionlint)
`1.7.12` over every workflow in `Lint & Types`. It uses the same shared
provisioner, with its own pinned version and four platform digests recorded in
the gate: a fresh extraction per run, and a fetch or digest mismatch that fails
rather than skips. It is not a marketplace action, so it runs without a
token.

The gate runs twice in CI: once over the real workflows, and once with
`--self-test` against a deliberately broken fixture that names a missing job,
an unknown runner label and an undefined step output. The fixture asserts all
three findings, so a future change that makes the gate exit 0 unconditionally
cannot stay green. The fixture lives under `scripts/__tests__/fixtures/`, not
`.github/workflows/`, so GitHub never treats it as a workflow.

Shellcheck integration is disabled with `-shellcheck=`. zizmor already covers
the dangerous half of shell bodies (template injection), the remaining
shellcheck findings on this tree are style-level, and leaving the integration
on would make the gate's verdict depend on whether the runner image happens to
ship shellcheck. The gate refuses a repository-level `actionlint.yaml` because
actionlint has no inline suppression: a config is its only path for hiding a
finding, and it can hide one across every workflow without appearing in the
workflow diff. Custom self-hosted labels are not a suppression: the reviewed
`CUSTOM_SELF_HOSTED_LABELS` list in `scripts/self-hosted-runner-labels.mjs`
(currently only `ram-4g`, the ghrunner pool's 4 GiB memory class) is written
to a temporary config inside the gate's disposable run directory and passed
with `-config-file`. actionlint accepts those labels and still rejects any
unknown label; a new custom label is a reviewed change to that list, pinned by
`ci-gate-wiring.test.ts`. The `--self-test` fixture also proves a literal
`ram-4g` selector is accepted while a broken workflow is still rejected.

## What the first run found, and what happened to it

The initial audit on 2026-12-01 reported **20 findings: 17 fixed, 3 suppressed
with a reason**. No finding was fixed by lowering the rule set.

| Rule | Findings | Resolution |
|---|---:|---|
| `template-injection` | 15 | Fixed by passing the value through `env:` and expanding `$NAME` in the shell. Two were high confidence: `github.base_ref` in `ci.yml`'s change-scope job. The rest were `vars.NEXT_PUBLIC_SITE_URL` and `steps.*.outputs` in the hosted-platform and Supabase workflows. |
| `excessive-permissions` | 2 | Fixed: `runner-health.yml` had `actions: write` and `issues: write` at workflow level, so every probe job inherited them. Both grants moved to the one `check-runners` job that uses them. |
| `dangerous-triggers` | 2 | Suppressed in `schema-check-trusted.yml`, which is the workflow whose header explains why: the `pull_request_target` half is data-only and runs base-branch scripts, and the `workflow_run` half starts only after `Supabase` succeeds on `main`. |
| `unsafe-checkout` | 1 | Suppressed at `allow-unsafe-pr-checkout`, which is required to read a fork's merge ref. The checkout is sparse (`supabase/migrations`) and executes nothing from it. |

The 15 template-injection findings were not all equally dangerous, but the fix
is the same and cheap: a shell variable cannot become shell syntax. The rule
does not need a severity judgement at review time if the boundary is uniform.

## Suppressing a finding

There is exactly one mechanism, and it is local to the construct:

```yaml
# zizmor: ignore[dangerous-triggers] — why this trigger is deliberate here
some_trigger:
```

or, on a value:

```yaml
allow-unsafe-pr-checkout: true # zizmor: ignore[unsafe-checkout] — why
```

Rules:

1. **A reason is mandatory, and the gate enforces it.** "It was noisy" is not
   a reason. Name the boundary that makes the construct safe (what is checked
   out, what runs, what token is present). A marker with nothing after the
   closing `]` fails `bun run check:workflows` before zizmor starts.
2. **Suppress the exact line, not the rule.** The marker goes on the finding's
   line, or the line immediately above it. Never disable an audit for the whole
   repository.
3. **Never hide a rule.** Do not add a blanket ignore, a config that disables an
   audit, or a lower `--min-severity`. If a new finding is a false positive, say
   so in the ignore comment; the next reader can then check the claim.
4. **The suppression is reviewed like code.** A `zizmor` ignore on a new
   workflow is the security decision, so it belongs in the diff and in review.

To see what the suppressions are hiding, run zizmor with `--no-ignores` using
the same pinned binary. The script deliberately takes no flags: the gate in CI
has one meaning, and auditing through the suppressions is a separate, manual
question.

## Updating the pin

1. Pick the release and download all four archives:
   `zizmor-{aarch64,x86_64}-{apple-darwin,unknown-linux-gnu}.tar.gz` from
   `https://github.com/zizmorcore/zizmor/releases`.
2. `shasum -a 256` each one and replace `ZIZMOR_VERSION`, the four literal
   zizmor asset names and the four `sha256` values in
   `scripts/check-workflows-security.mjs`. Only
   that pin data changes; the download, cache, digest and extraction mechanism
   lives in `scripts/pinned-release-binary.mjs` and is shared with actionlint.
3. Run `bun run check:workflows` locally. A new rule will show up as a new
   finding; fix it or suppress it with a reason before shipping the bump.
4. Push and confirm the `Lint & Types` step passes on the runner. The runner is
   ARM64 Linux, so it exercises the `linux-arm64` archive that a developer Mac
   cannot.

actionlint is pinned the same way in `scripts/check-actions-semantics.mjs`:
replace `ACTIONLINT_VERSION` and the four digests in one commit — asset names
derive from the version and each platform suffix — then run
`bun run check:actions`. Its release publishes a checksum file, but the digest
still belongs in this repository so it is reviewed with the bump.

## The shape gate: workflow hygiene

```bash
bun scripts/check-workflow-hygiene.mjs
```

zizmor answers "can this workflow be made to do something it should not". This
one answers the three properties GitHub leaves **implicit**, none of which is a
security finding and none of which is visible in a green run:

| Property | Default when absent | Consequence |
|---|---|---|
| `timeout-minutes` on each job | **360 minutes** | a wedged step holds a runner for six hours, and the run ends `cancelled` rather than failed |
| top-level `permissions:` | the repository setting | the token grant is not in the diff, and it is read-only on a fork whatever the setting says |
| `concurrency:` on a `schedule` or `workflow_dispatch` workflow | none | a second run starts beside the first; neither trigger dedupes or supersedes |

It found all three on the tree it was written against:
`auto-assign-issues.yml` had no job timeout, `apply-migrations-manual.yml`
could be dispatched twice concurrently — two clients applying the same pending
migrations, because the applier is not a lock — and
`supabase-type-freshness.yml` could overlap its own daily cron, where the
slower run can finish last and report yesterday's schema as today's.

Five deliberate limits, each of which is a rule rather than an oversight:

- **`360` is rejected.** It *is* the default, so declaring it bounds nothing
  while looking like a bound. The value must be a literal whole number below
  it; a `${{ … }}` expression is reported, because a bound the gate cannot
  evaluate is not a bound it can check.
- **Concurrency is required by trigger, not blanket.** An `issues:` handler
  runs once per event, and a shared group would cancel one issue's assignment
  so another could proceed — the opposite of the fix. `cancel-in-progress` is
  left to the author: it is a decision about the work, not a formatting rule,
  and a cancelled comparison reports nothing at all.
- **`permissions: {}` passes, a bare `permissions:` key does not.** The rule is
  that the grant is written where it can be reviewed, not that it is non-empty.
  A key with no body parses to `null` and grants nothing while reading like a
  declaration, so the value must be a scope mapping, `read-all` or `write-all`.
- **The rule is checked at workflow level, not job level.** A job-level
  `concurrency:` group says nothing about the other jobs, while a reader
  skimming that job would think the workflow was serialized.
- **A job that calls a reusable workflow is exempt from the timeout rule.**
  GitHub does not allow `timeout-minutes` on a job whose body is `uses:`, so a
  finding there would have no valid fix; the called workflow owns its own jobs
  and their bounds. The same reasoning is why this gate never asks for a
  property the platform makes impossible to declare.

## Related gates

| Question | Gate |
|---|---|
| Does the workflow parse? | `bun scripts/hooks/workflow-yaml.mjs .github/workflows/*.yml` |
| Is every `uses:` a full commit SHA? | same script, `scripts/hooks/action-pinning.mjs` |
| Can the workflow be made to execute attacker-controlled text? | `bun run check:workflows` (this page) |
| Does the workflow reference a secret/variable that does not exist? | `bun scripts/check-ci-env.mjs` |
| Is every job bounded, is the token grant in the diff, can two unattended runs overlap? | `bun scripts/check-workflow-hygiene.mjs` |
