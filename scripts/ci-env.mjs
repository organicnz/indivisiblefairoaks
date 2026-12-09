/**
 * Declared contract for GitHub Actions configuration.
 *
 * Lives beside its only consumer (`check-ci-env.mjs`) rather than in `src/`,
 * because nothing in the application imports it: it is a build-time contract
 * for the workflows, not runtime code.
 *
 * This is the single inventory of everything the workflows expect to exist in the
 * repository's secrets/variables store. `scripts/check-ci-env.mjs` diffs it against
 * what the workflow files actually reference, so drift fails at commit time rather
 * than at 3am when a job starts and `${{ secrets.X }}` silently expands to empty.
 *
 * ## Why this exists
 *
 * Nothing documented the required set. `supabase/functions/env.example.md`
 * documents the *edge function* contract, not the Actions one, so onboarding
 * meant reading four workflow files. Worse, there was nothing to catch the
 * reverse case: a secret renamed in the dashboard and not in YAML produces no
 * error at commit time — the step just runs with an empty value and fails
 * somewhere unrelated.
 *
 * ## secrets vs vars
 *
 * A `NEXT_PUBLIC_*` value is inlined into the client bundle by Next.js and is
 * readable by every visitor. It is configuration, not a credential, and belongs
 * in *variables*. That distinction is not cosmetic: repository secrets are not
 * exposed to `pull_request` runs from forks, so a value stored as a secret
 * arrives empty on any fork PR. See `.github/workflows/ci.yml`.
 */

export const VARIABLES = {
  /** Canonical origin. Drives metadataBase, canonicals, sitemap, robots. */
  NEXT_PUBLIC_SITE_URL: {
    required: true,
    example: 'https://test.indivisiblefairoaks.org',
    note: 'The apex at cutover; the staging host before it.',
  },
  NEXT_PUBLIC_SUPABASE_URL: {
    required: true,
    example: 'https://<project-ref>.supabase.co',
  },
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: {
    required: true,
    example: 'sb_publishable_…',
    note: 'Anon-role key. Safe in vars, not secrets — it is shipped to the browser.',
  },
  SUPABASE_PROJECT_REF: {
    required: true,
    example: '<project-ref>',
  },
  /** Vercel project identity. Public identifiers from the dashboard, never
   * credentials. Let the secret audit address the project through the REST
   * API instead of depending on `vercel link` state that cannot exist on a
   * runner (and on a CLI that cannot run there). */
  VERCEL_PROJECT_ID: {
    required: true,
    example: 'prj_…',
  },
  VERCEL_ORG_ID: {
    required: true,
    example: 'team_…',
  },
};

export const SECRETS = {
  /**
   * Bearer secret for the tokenless cron routes. The same value must exist in
   * the host environment: the route compares the header against it, and pg_cron
   * reads it from Vault to call those routes. It lives here so the secret audit
   * can compare the CI copy against the host contract.
   */
  CRON_SECRET: {
    required: true,
    note: 'Must equal the host CRON_SECRET; pg_cron stores the same value in Vault for the ICE crawl and alert jobs.',
  },
  /** Supabase Management API PAT — deploys edge functions, applies migrations. */
  SUPABASE_ACCESS_TOKEN: {
    required: true,
    note: 'Personal access token, account-scoped. Create under Supabase → Account → Access Tokens.',
  },
  /**
   * Project-scoped PAT with Database Read only. Both the generated-types
   * endpoint and the database-query endpoint accept `database_read` (queries
   * run read-only), so this token can run the type, migration-history and
   * schema-hygiene checks but cannot deploy functions or apply migrations.
   * Optional while it is being provisioned: every read-only Management API
   * check falls back to SUPABASE_ACCESS_TOKEN. The scheduled freshness workflow
   * reports an explicit UNKNOWN skip only when neither credential exists.
   */
  SUPABASE_READ_ONLY_ACCESS_TOKEN: {
    required: false,
    note: 'Scoped PAT, one project, Database Read. Preferred by read-only Management API checks; falls back to SUPABASE_ACCESS_TOKEN when unset.',
  },
  /** Direct Postgres password, used with the pooler for advisory-lock migrations. */
  SUPABASE_DB_PASSWORD: {
    required: true,
    note: 'The database role password, not the pooler password.',
  },
  /** Supavisor connection string. */
  SUPABASE_POOLER_URL: {
    required: true,
    // Deliberately not a copy-pasteable URL. A realistic-looking connection
    // string in a repo is both a false positive for the no-secrets guard (which
    // pattern-matches credentials) and a bad thing to have sitting on disk.
    example: 'Dashboard -> Connect -> Connection string -> URI, port 6543 (pooler)',
  },
  /** New-style service-role key. Grants full RLS-bypass on the database. */
  SUPABASE_SECRET_KEY: {
    required: true,
    note: 'Full bypass of RLS. Used by the scheduled walle-refresh workflow and the admin E2E server reads — never expose to the client.',
  },
  /** Fine-grained PAT for the self-hosted runner fleet. */
  RUNNERS_TOKEN: {
    required: false,
    note: 'Falls back to GITHUB_TOKEN. Needed only for runner-management API calls that the default token cannot make.',
  },
  /**
   * Vercel API token for the read-only env audit. Held in the repository
   * since 2026-09-04 with no
   * consumer, which is the state the secret audit was built to surface: a
   * credential in a store, referenced by nothing, discoverable only by reading
   * the dashboard. `.github/workflows/secret-audit.yml` is that consumer — it
   * is the only way to read the Vercel environment, which is a legacy store now
   * that the self-hosted host serves requests.
   */
  VERCEL_TOKEN: {
    required: true,
    note: 'Needs project env read scope, or the audit reports the Vercel store as UNKNOWN.',
  },
  /**
   * Fine-grained PAT used only by the secret audit to list repository secrets
   * and variables. `GITHUB_TOKEN` cannot do this: the endpoint requires
   * repo-admin scope, which the default token never grants.
   *
   * Optional because its absence is not an outage — the audit reports the two
   * GitHub stores as UNKNOWN rather than clean, and reconciles Supabase and
   * Vercel regardless. That distinction is the whole point: an unreadable store
   * must never read as a passing one.
   */
  GH_AUDIT_TOKEN: {
    required: false,
    note: 'Fine-grained PAT, repository permissions limited to Actions -> Secrets: read. Read-only.',
  },
  /**
   * Seeded credentials for the authenticated e2e suite.
   *
   * The admin has a verified TOTP factor because admin pages require one; the
   * same MFA-enrolled admin drives `/admin`, `/auth/mfa` and the content
   * editor. The member is non-admin and has no factor, because the account
   * panel's optional policy and the member repeated-load test need that state.
   * The setup project answers the challenge and writes the storage state the
   * admin suite consumes.
   *
   * All optional, and all absent by default. The specs `test.skip` rather than
   * weaken an assertion, so an unseeded project skips instead of failing — and
   * a skipped auth suite must never be read as a passing one, which is why
   * these are declared here rather than discovered at 3am.
   *
   * These are E2E-only credentials for the configured Supabase project, not a
   * production admin. The project is not necessarily isolated: staging and
   * production share one in this repository, so treat the fixture as privileged.
   */
  E2E_ADMIN_EMAIL: {
    required: false,
    note: 'MFA-enrolled admin on the configured Supabase project. Enables the auth setup, admin-authenticated and mfa-challenge specs.',
  },
  E2E_ADMIN_PASSWORD: {
    required: false,
    note: 'Password for E2E_ADMIN_EMAIL. The setup answers the admin gate\'s required TOTP challenge.',
  },
  /**
   * Base32 TOTP seed for the admin fixture's verified factor.
   *
   * `e2e/helpers/admin-auth.ts` derives each current code locally (HMAC-SHA1
   * over the 30-second counter) and refuses to read the value outside the e2e
   * build or CI. A real enrollment reveals the secret once, at QR-scan time, so
   * it has to be seeded rather than captured. Re-enrolling the factor
   * invalidates this value.
   */
  E2E_ADMIN_TOTP_SECRET: {
    required: false,
    note: 'Base32 secret of the admin fixture\'s verified TOTP factor. Read by e2e/helpers/admin-auth.ts in the e2e build/CI, and by scripts/seed-e2e-users.mjs locally to step up before rotating the factor. Never read by app code.',
  },
  E2E_MEMBER_EMAIL: {
    required: false,
    note: 'Non-admin member with no MFA factor on the configured Supabase project. Enables the member half of e2e/account-load.spec.ts and its optional-policy panel assertions.',
  },
  E2E_MEMBER_PASSWORD: {
    required: false,
    note: 'Password for E2E_MEMBER_EMAIL. The member signs in without an MFA challenge.',
  },
  /**
   * Sentry user auth token. Build-time only: the Sentry Next.js plugin reads it
   * to upload source maps, and to nothing else — it never reaches the client
   * bundle or any runtime code. `next.config.ts` passes `undefined` instead for
   * e2e builds, so a bundle that is never deployed never uploads maps under the
   * release its production twin uses.
   */
  SENTRY_AUTH_TOKEN: {
    required: true,
    note: 'sntryu_ user token. Used by the ci.yml build job; the host image reads its own copy from the rendered environment.',
  },
};

