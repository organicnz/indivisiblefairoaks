# GitHub Actions Configuration

Everything the workflows expect to find in the repository's
**Settings → Secrets and variables → Actions** store, and why each value lives
where it does.

**The contract is machine-checkable.** `scripts/ci-env.mjs` is the source of
truth; `scripts/check-ci-env.mjs` diffs it against what the workflow files
actually reference and runs in the pre-commit gate. Do not edit the inventory
without editing the workflows, or vice versa.

```bash
bun scripts/check-ci-env.mjs          # verify
bun scripts/check-ci-env.mjs --list   # print this page's content
```

---

## Variables (not secrets)

**Settings → Secrets and variables → Actions → Variables → New repository variable**

| Name | Example | Used by |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://test.indivisiblefairoaks.org` | `ci.yml` (build + health probe) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | `ci.yml`, `supabase.yml`, `walle-refresh.yml` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | `ci.yml`, `supabase.yml` |
| `SUPABASE_PROJECT_REF` | `<project-ref>` | `schema-check-trusted.yml`, `supabase.yml`, `supabase-type-freshness.yml`, `secret-audit.yml` |

### Why these are variables and not secrets

`NEXT_PUBLIC_*` is inlined by Next.js into the client bundle. Anyone can read
your Supabase publishable key and your site URL out of the shipped JavaScript —
they are public by construction, and treating them as credentials only obscures
which values actually need protecting.

It is also a functional bug, not just untidy. `ci.yml` triggers on
`pull_request`, and **GitHub does not expose repository secrets to
`pull_request` runs from forks**. With these stored as secrets, any fork PR
received empty values, and because `src/lib/env.ts` supplies a `.default()` for
each one, the build did not fail — it silently succeeded against placeholder
credentials. Green CI that proved nothing. Repository *variables* are available
to fork PRs, so the build is now deterministic in every case.

### This drifted, and nothing local caught it (fixed 2026-10-03)

On 2026-10-02 the three `NEXT_PUBLIC_*` values were **secrets** in the live
repository while `ci.yml` read them as `vars.*`. Every job that needed them got
empty strings, and the symptom appeared in the least obvious place possible — not
in the build, which `env.ts`'s `.default()` absorbed, but in `vitest`, which
validates the same schema and threw a `ZodError` on three `invalid_format`
issues. The run failed as "Tests & Coverage" while the real fault was
configuration. It is now fixed by creating the three variables; the redundant
secrets of the same names remain and can be deleted.

Two things about that worth keeping:

- **The offline checker cannot see this class of fault.** `check-ci-env.mjs`
  proves `scripts/ci-env.mjs` agrees with the workflow files. Every file was
  correct the whole time; only the dashboard was wrong. The live reconciliation
  (`bun run secrets:audit`) is the thing that catches it, and it was already
  reporting `public-in-secret-store` as CRITICAL for exactly these three names.
- **A `ZodError` naming three env vars is a configuration failure wearing a test
  failure's clothes.** Read the paths in the error before blaming the suite.

## Secrets

**Settings → Secrets and variables → Actions → Secrets → New repository secret**

| Name | Scope | Used by |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Account PAT | `supabase.yml` — edge function deploys, migration apply; read-only Management API checks in `schema-check-trusted.yml`, `schema-hygiene.yml`, and `supabase-type-freshness.yml` when the scoped token is absent |
| `SUPABASE_READ_ONLY_ACCESS_TOKEN` | Scoped PAT — one project, Database Read | Optional preferred token for `schema-check-trusted.yml` migration-history and schema-hygiene checks, `supabase.yml` types job, and `supabase-type-freshness.yml` |
| `SUPABASE_DB_PASSWORD` | Database role password | `supabase.yml` — advisory-lock migration path |
| `SUPABASE_POOLER_URL` | Supavisor connection string | `supabase.yml` — pooled migration path |
| `SUPABASE_SECRET_KEY` | Service-role key (**bypasses RLS**) | `walle-refresh.yml`, `ci.yml` E2E server reads |
| `RUNNERS_TOKEN` | Fine-grained PAT | `runner-health.yml` (optional — falls back to `GITHUB_TOKEN`) |
| `SENTRY_AUTH_TOKEN` | Sentry user token (`sntryu_`) | `ci.yml` build job — source-map upload only; never inlined, never read by runtime code. `next.config.ts` passes `undefined` for e2e builds so undeployed bundles never upload. The host image reads its own copy from the rendered environment. |

### Optional E2E fixtures

The authenticated Playwright specs skip when these are absent; they are kept as
secrets because the passwords and TOTP seed are credentials for test accounts.

| Name | Used by |
|---|---|
| `E2E_ADMIN_EMAIL` | `ci.yml` E2E jobs — MFA-enrolled admin on the configured Supabase project |
| `E2E_ADMIN_PASSWORD` | `ci.yml` E2E jobs — password for that admin |
| `E2E_ADMIN_TOTP_SECRET` | `ci.yml` E2E jobs — base32 seed of its verified TOTP factor |
| `E2E_MEMBER_EMAIL` | `ci.yml` E2E jobs — non-admin member with no MFA factor |
| `E2E_MEMBER_PASSWORD` | `ci.yml` E2E jobs — password for that member |

`E2E_SEED_ALLOW_REMOTE=1 bun scripts/seed-e2e-users.mjs` creates or rotates both
fixtures and writes the values to the git-ignored `.env.local`; it prints the
names, never the values. `--member-only` rotates just the member and leaves the
admin fixture untouched. The opt-in is required for a non-loopback project
because the script rotates passwords and an admin TOTP factor. `e2e/helpers/admin-auth.ts`
reads the TOTP seed only when `NEXT_E2E_BUILD=true` or `CI=true`, and application
code never imports it; the seed script also reads it locally to step up before
rotating the factor. Re-enrolling the factor invalidates the secret, so rotate
the GitHub secret in the same step.

The E2E job also needs the existing `SUPABASE_SECRET_KEY`: `/admin` performs
server-side Supabase reads with it, and without it the page renders the error
boundary before the MFA challenge. The setup skips the admin suite when that key
is absent rather than pretending the surface passed.

The member has no MFA factor, so `e2e/account-load.spec.ts` can assert the
optional account policy and Enable 2FA on the default run. The remaining write
tests are the CRM create/edit/delete test and the MFA lifecycle test; both
require `E2E_ALLOW_DB_WRITES=1`.

`SUPABASE_READ_ONLY_ACCESS_TOKEN` is for the read-only Management API checks
only. The generated-types endpoint and the database-query endpoint both accept
**Database Read** (queries run read-only), so a project-scoped PAT with that
single permission is sufficient for `check-supabase-types`, `check-migrations`
and `check-schema-hygiene`; it cannot deploy functions or apply migrations. It
is optional while the repository transitions: every read-only check falls back
to `SUPABASE_ACCESS_TOKEN`, and the scheduled freshness workflow reports an
explicit UNKNOWN skip only when neither credential is configured. Create it
under [Account → Access Tokens](https://supabase.com/dashboard/account/tokens) with
the canonical project selected and only **Database → Read** enabled.

### The one that will hurt you

`SUPABASE_SECRET_KEY` grants full bypass of RLS on the entire database. It is
used server-side by the scheduled workflow that refreshes a stored procedure
and by the E2E web server that renders admin pages. If it leaks, the entire
row-level security model is decorative. Treat a rotation as urgent, not
optional.

---

## Least privilege

Every workflow declares an explicit top-level `permissions:` block. The two that
hold credentials (`walle-refresh.yml`, `runner-health.yml`) previously had none
and inherited the repository default, which may grant write.

```yaml
permissions:
  contents: read
```

`check-ci-env.mjs` fails the commit if a credentialed workflow loses this.

## Known non-secret

`SUPABASE_PROJECT_REF` is the public project identifier and is safe to read. It
was previously a YAML literal inside `supabase.yml`, which meant changing it
required a code review; it now lives with the rest of the Supabase identity
values.

---

## What is deliberately absent

- **No Stripe, Resend, Vercel or Cloudflare values.** Nothing in CI touches
  them. Stripe/Resend live in the host environment; Cloudflare is DNS state.
  Duplicating them into the Actions store would create a second source of truth
  that can silently drift from the one that actually serves requests.
- **No `NEXT_E2E_BUILD`, `CONTACT_*` or rate-limit tuning.** These are set inline
  in the e2e job or in `playwright.config.ts`; they are test scaffolding, not
  environment.
- **`VERCEL_TOKEN` is not a CI env var.** `ci-env.mjs` declares it only for the
  read-only audit, which `secret-audit.yml` passes to the legacy Vercel store.
  No workflow deploys with it; production ships from the self-hosted runbook.

## Action pinning

All remote actions are pinned to immutable commit SHAs, with the upstream tag
recorded in a trailing comment:

```yaml
uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
```

The SHAs were resolved with `git ls-remote` and the GitHub API against the
upstream tags. When upgrading an action, re-resolve its tag rather than
replacing the pin with a floating major version.

The `workflow-yaml` guard rejects a remote `uses:` reference that is not a full
commit SHA. It runs on staged workflows at commit time and over every workflow
in the lint job, so a floating ref cannot bypass the policy with `--no-verify`.
