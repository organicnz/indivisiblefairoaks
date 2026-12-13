/**
 * Declared contract for the app's runtime environment on the host.
 *
 * The contract has two consumers: `scripts/render-backend-env.mjs` renders the
 * host's `.env.local` from it, and `scripts/check-env-contract.mjs` proves the
 * code reads every entry. The live audit compares the same contract against
 * the stores, including the host file.
 *
 * The other stores are:
 *
 *   1. GitHub Actions       → scripts/ci-env.mjs
 *   2. Supabase edge secrets → supabase/functions/secrets.manifest.mjs
 *   3. Supabase Vault        → not used (environment injection is correct at this size)
 *
 * A mistake here is a production incident rather than a red pipeline. It is
 * also the hardest store to audit from the repository, which is why the
 * contract is declared here and checked offline against the code.
 *
 * ## secrets vs vars
 *
 * The same rule as GitHub applies: a `NEXT_PUBLIC_*` value is inlined into the
 * client bundle at build time and is readable by every visitor. It is
 * configuration, not a credential. A value in `SECRETS` is read only by the
 * server or the build, and never carries that prefix.
 *
 * The exposure surface is worth being precise about: the repository is private,
 * but the *built JavaScript* is served to the public. A Stripe secret key placed
 * under a `NEXT_PUBLIC_` prefix would be shipped to every browser. Nothing in
 * this manifest relies on a secret being non-`NEXT_PUBLIC_` by accident.
 */

export const VARS = {
  // Build identity for `/api/health`. Neither is set anywhere: `next.config.ts`
  // computes both when it is evaluated at build time and inlines them into the
  // server bundle. Declared here so the contract check knows the reads are
  // intentional, with `required: false` so nobody is told to configure them.
  DEPLOYMENT_COMMIT_SHA: {
    required: false,
    note:
      'Computed by next.config.ts at build (GITHUB_SHA in the image build). Do ' +
      'not set it on the host — the build value wins and a value there would be ' +
      'ignored.',
  },
  DEPLOYMENT_BUILT_AT: {
    required: false,
    note:
      'The build clock, inlined by next.config.ts. Do not set it on the host — it ' +
      'describes when the artifact was built, not when a request arrived.',
  },
  // Kept because the geo route still recognises a Vercel-shaped request. No
  // request takes that path on the current host: Cloudflare sets cf-* headers,
  // which win, and forged x-vercel-ip-* headers are ignored (e2e covers it).
  VERCEL: {
    required: false,
    example: '1',
    note:
      'Set by the Vercel platform only, never by hand. The geo route uses it to ' +
      'choose x-vercel-ip-* headers. Absent on the self-hosted Cloudflare ' +
      'backend, which selects cf-* headers instead and ignores client-supplied ' +
      'Vercel location headers.',
  },
  NEXT_PUBLIC_SITE_URL: {
    required: true,
    example: 'https://test.indivisiblefairoaks.org',
    note:
      'The canonical origin. Drives metadataBase, every canonical URL, og:url, ' +
      'sitemap.xml and robots.txt. A non-apex value makes the build emit ' +
      '`noindex, nofollow` site-wide. THIS IS THE APEX-CUTOVER VARIABLE.',
  },
  NEXT_PUBLIC_SUPABASE_URL: {
    required: true,
    example: 'https://<project-ref>.supabase.co',
  },
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: {
    required: true,
    example: 'sb_publishable_…',
    note: 'Anon-role. Shipped to the browser by design — safe as a var.',
  },
  // Server-only, not NEXT_PUBLIC_: only the Next server calls this.
  CRM_BROADCAST_FUNCTION_URL: {
    required: false,
    example: 'https://<project-ref>.supabase.co/functions/v1/crm-broadcast-send',
    note:
      'Background broadcast sender. Absent, a chapter-wide send fails with an ' +
      'explicit "sender is not configured" error rather than attempting delivery ' +
      'inside a request that cannot survive it. Set this together with deploying ' +
      'the crm-broadcast-send edge function.',
  },
  NEXT_PUBLIC_SENTRY_DSN: {
    required: true,
    example: 'https://<key>@o4509901022691328.ingest.de.sentry.io/<projectId>',
    note:
      'Sentry error monitoring for the indivisiblefairoaks-web project. Public ' +
      'by construction — the client SDK ships it in the bundle — so a var, ' +
      'never a secret. Absent, the SDK never initialises, which is how local ' +
      'dev and the CI/e2e builds stay quiet: neither may file events against ' +
      'the production project.',
  },
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: {
    required: false,
    example: 'phc_…',
    note:
      'PostHog event analytics. Public by construction — the client SDK ships it ' +
      'in the bundle — so a var, never a secret. Absent, src/lib/posthog.ts never ' +
      'imports the SDK: local dev, CI and the e2e bundle file no events, which ' +
      'is the same switch shape NEXT_PUBLIC_SENTRY_DSN uses. PostHog is used for ' +
      'named journey events only; no pageview stream is recorded and session ' +
      'replay is not enabled. Setting this also widens the CSP to ' +
      'https://*.posthog.com (see next.config.ts).',
  },
  RESEND_FROM_EMAIL: {
    required: true,
    example: 'contact@indivisiblefairoaks.org',
    note:
      'Must be on a domain with a published Resend DKIM record or DMARC fails. ' +
      'The apex SPF authorises Google only, so apex mail passes on DKIM alignment ' +
      'alone — a single point of failure. See docs/infrastructure-and-email-recovery-log.md §8.',
  },
  ADMIN_ORDER_EMAIL: {
    required: false,
    example: 'contact@indivisiblefairoaks.org',
    note: 'Where order notifications go. Defaults in code.',
  },
  CONTACT_RATE_LIMIT_MAX: {
    required: false,
    example: '3',
    note: 'Contact submissions per window, per IP. Defaults in code.',
  },
  ICE_DISCOVERY_AUTO_PUBLISH: {
    required: false,
    example: 'false',
    note:
      'Discovery intake switch. Defaults to false; when true, new rows are submitted for publication but still require human rights confirmation.',
  },
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: {
    required: false,
    example: 'B…',
    note:
      'Web Push public key for ICE surge alerts. Public by construction — it is ' +
      'the applicationServerKey given to PushManager. Absent, the phone-alert ' +
      'control reports that push is unconfigured; email alerts still work.',
  },
  VAPID_SUBJECT: {
    required: false,
    example: 'mailto:contact@indivisiblefairoaks.org',
    note:
      'VAPID contact subject. An address, not a credential; it is sent in the ' +
      'signed JWT, so it is a var rather than a secret.',
  },
}

export const SECRETS = {
  SUPABASE_SECRET_KEY: {
    required: true,
    example: 'sb_secret_…',
    note:
      'Service-role key. Bypasses RLS on the entire database. Used by ' +
      'src/lib/supabase-server.ts for every server-side read. This is the single ' +
      'most damaging value in the repository — a leak makes the row-level ' +
      'security model decorative.',
  },
  RESEND_API_KEY: {
    required: true,
    example: 're_…',
    note: 'Contact form delivery and order confirmation. src/lib/email.ts.',
  },
  RESEND_WEBHOOK_SECRET: {
    required: true,
    example: 'whsec_…',
    note:
      'Verifies Resend webhook signatures on /api/webhooks/resend. ' +
      'Absent, every delivery event is rejected with 400 and bounces never ' +
      'suppress — read via env.RESEND_WEBHOOK_SECRET, never Bun.env.',
  },
  ZAI_API_KEY: {
    required: false,
    example: '…',
    note:
      'Server-only key for the source-grounded AI extraction pass in ' +
      'src/lib/ice-crawl.ts. Absent, the crawler uses deterministic HTML, RSS ' +
      'and StopICE XML extraction and still stores every report it can parse.',
  },
  VAPID_PRIVATE_KEY: {
    required: false,
    example: '…',
    note:
      'Web Push private key for ICE surge alerts. Must pair with ' +
      'NEXT_PUBLIC_VAPID_PUBLIC_KEY; absent, the notify route skips push and ' +
      'email delivery continues.',
  },
  CRON_SECRET: {
    required: false,
    example: '64-hex-character-secret',
    note:
      'Bearer token for the pg_cron -> /api/ice-rapid/notify request. Read from ' +
      'env by the route and stored in Supabase Vault by ' +
      'scripts/seed-ice-alert-cron.mjs. Absent, the route answers 503 rather ' +
      'than accepting unauthenticated sends.',
  },
  SENTRY_AUTH_TOKEN: {
    required: true,
    example: 'sntryu_…',
    note:
      'Build-time only: the Sentry Next.js plugin uploads source maps with ' +
      'it during production builds. Never inlined, never read by runtime code — ' +
      'its only reader is next.config.ts, which next.config callers outside ' +
      'src/ do not show to the offline checker, so this entry documents a ' +
      'deliberate exception to the "declared but unread" rule rather than ' +
      'drift. CI builds read their own copy from GitHub Secrets.',
  },
}

/**
 * Set only in CI, never on the host. Listed so a checker can assert they are
 * NOT configured in production — a stray production value here would route
 * real contact submissions into a test harness.
 */
export const CI_ONLY = {
  NEXT_E2E_BUILD: 'Enables Playwright testing hooks in a production build.',
  CONTACT_SUBMISSION_TEST_MODE: 'Short-circuits contact delivery for e2e.',
  CONTACT_FUNCTION_URL: 'Points notifications at the e2e mock server.',
  NEXT_SKIP_ENV_VALIDATION: 'Bypasses Zod validation. Build-time only.',
}

export const ALL_VARS = Object.keys(VARS);
export const ALL_SECRETS = Object.keys(SECRETS);
