/**
 * Declared contract for Supabase **Edge Function** secrets.
 *
 * Edge function secrets are a third configuration store, separate from GitHub
 * Actions (see scripts/ci-env.mjs) and from anything in the repository:
 *
 *   - `supabase functions deploy` ships CODE ONLY. The deploy workflow in
 *     .github/workflows/supabase.yml never runs `supabase secrets set`.
 *   - Secrets are therefore set out-of-band, by hand, in the Supabase dashboard.
 *   - Nothing in CI can see them. The "Verify live edge functions" job probes each
 *     function, but every probe fails on a validation or method check that happens
 *     BEFORE any secret is read — a missing STRIPE_SECRET_KEY or ZAI_API_KEY
 *     passes verification green and fails silently for users at runtime.
 *
 * `scripts/check-edge-secrets.mjs` keeps this manifest honest against the code
 * and against `env.example.md`; the deploy workflow additionally asserts every
 * `operator` secret is actually present in the hosted project.
 *
 * ## How to set them
 *
 *   supabase secrets set --project-ref <ref> KEY=VALUE …
 *
 * or Dashboard → Project Settings → Edge Functions → Secrets.
 *
 * ## Supabase Vault: pg_cron credentials only
 *
 * Edge Functions read credentials from environment variables at cold start.
 * Vault holds the values that database-side pg_cron/pg_net jobs need: the app
 * URL, the Next.js cron bearer, the Functions base URL, and the scan key. The
 * seed script upserts those rows and reads `vault.decrypted_secrets` inside
 * each scheduled command, so no credential is stored in `cron.job.command`.
 *
 * A Postgres-only consumer cannot read an edge function's environment; that
 * separation is why both stores exist.
 */

/** Injected by the Supabase platform; not settable, not listed by `secrets list`. */
export const PLATFORM_INJECTED = {
  SUPABASE_URL: 'Project API URL.',
  SUPABASE_ANON_KEY: 'Anon-role key.',
  SUPABASE_SERVICE_ROLE_KEY: 'Service-role key. Bypasses RLS — never expose to a client.',
}

/**
 * New-style publishable/secret key formats, also platform-managed.
 *
 * These were missing from this manifest while being present in the hosted
 * project, which is how a store ends up with values nobody has written down.
 * The live audit found all three sitting in `secrets list` unread by any
 * function.
 *
 * The `not listed by secrets list` claim above is also wrong for this project:
 * `supabase secrets list` returns SUPABASE_URL, SUPABASE_ANON_KEY and
 * SUPABASE_SERVICE_ROLE_KEY. See scripts/secrets-registry.mjs, which expects
 * them in both buckets because that is what the store actually contains.
 */
export const PLATFORM_INJECTED_PLURAL = {
  SUPABASE_PUBLISHABLE_KEYS: 'Plural publishable-key set. Client-side, RLS-scoped.',
  SUPABASE_SECRET_KEYS: 'Plural secret-key set. Bypasses RLS — never expose to a client.',
  SUPABASE_JWKS: 'Signing keys for JWT verification. Public.',
}

/**
 * Operator-managed secrets, per function. `verify: false` marks a value the code
 * reads but tolerates being absent (a feature degrades rather than the function
 * failing). Anything `verify: true` must be present in the hosted project or the
 * deploy pipeline fails.
 */
export const FUNCTION_SECRETS = {
  // ── Cross-cutting ────────────────────────────────────────────────────────
  // Declared here rather than per-function because three functions read it and
  // the value must be identical across all of them (it is a CORS origin and a
  // URL prefix). It is currently mis-defaulted in code to the apex, which 302s
  // to the legacy Google Site — see env.example.md.
  _shared: {
    // Host-local container port. Not a hosted secret: the same code runs under
    // the Supabase runtime (which supplies the listener) and under one Deno
    // container per function on the host, where each must bind its own port.
    FUNCTION_PORT: {
      verify: false,
      note: 'Host container listener port; absent under the hosted edge runtime.',
    },
    APP_URL: {
      verify: true,
      note:
        'CORS origin and WALL-E citation URLs. The code ' +
        "defaults to 'https://indivisiblefairoaks.org', which is wrong until cutover: the apex " +
        'redirects to the legacy Google Site, so every citation and return URL points ' +
        'somewhere that does not serve this app.',
    },
  },

  'notify-contact': {
    RESEND_API_KEY: { verify: true, note: 'Sends the contact notification. Absent → silent no-send.' },
    RESEND_FROM_EMAIL: { verify: false, note: 'Defaults in code.' },
    ADMIN_ORDER_EMAIL: { verify: false, note: 'Defaults in code.' },
    BACKEND_VERIFY_EMAIL: {
      verify: false,
      note:
        'Destination for explicitly marked backend verification probes. Missing means the probe is skipped; it never falls back to the chapter inbox.',
    },
  },
  'notify-registration': {
    RESEND_API_KEY: {
      verify: true,
      note: 'Sends the new-registration notification. Absent → 503 email_not_configured and the row stays unclaimed.',
    },
    RESEND_FROM_EMAIL: { verify: false, note: 'Defaults in code.' },
    ADMIN_ORDER_EMAIL: { verify: false, note: 'Fallback recipient when ADMIN_REGISTRATION_EMAIL is unset.' },
    ADMIN_REGISTRATION_EMAIL: {
      verify: false,
      note: 'Destination for new-registration notifications. Falls back to ADMIN_ORDER_EMAIL.',
    },
  },
  'crm-broadcast-send': {
    RESEND_API_KEY: {
      verify: true,
      note:
        'Delivers queued chapter broadcasts. Absent → the send fails immediately and the ' +
        'broadcast is marked failed rather than silently doing nothing. The GET health route ' +
        'returns { ready: false, missing: ["RESEND_API_KEY"] } when this is unset, so ' +
        'dispatchBroadcastSender() can surface the misconfiguration before queuing a send.',
    },
    RESEND_FROM_EMAIL: { verify: false, note: 'Defaults in code.' },
    ADMIN_ORDER_EMAIL: { verify: false, note: 'Reply-to and List-Unsubscribe mailto. Defaults in code.' },
    APP_URL: {
      verify: true,
      note:
        'Prefix for the per-recipient one-click unsubscribe URL. Defaults to the apex, which ' +
        '302s to the legacy Google Site — see the _shared note above. The GET health route ' +
        'returns { ready: false, missing: ["APP_URL"] } when this is unset, giving ' +
        'dispatchBroadcastSender() an early, actionable signal before any email is attempted.',
    },
  },
  search: {
    SEARCH_RATE_LIMIT_MAX: { verify: false, note: 'Defaults in code. Tuning, not a credential.' },
    SEARCH_RATE_LIMIT_WINDOW_MIN: { verify: false, note: 'Defaults in code.' },
    SEARCH_RPC_TIMEOUT_MS: { verify: false, note: 'Defaults in code.' },
  },
  'wall-e-chat': {
    ZAI_API_KEY: { verify: false, note: 'Primary model provider. Function degrades if absent.' },
    GROQ_API_KEY: { verify: false, note: 'Fallback provider. Function degrades if absent.' },
    WALLE_ZAI_MODEL: { verify: false, note: 'Model name, not a credential.' },
    WALLE_GROQ_MODEL: { verify: false, note: 'Model name, not a credential.' },
    WALLE_RATE_LIMIT_MAX: { verify: false, note: 'Defaults in code.' },
    WALLE_RATE_LIMIT_WINDOW_MIN: { verify: false, note: 'Defaults in code.' },
  },
  'ice-case-brief': {
    ZAI_API_KEY: {
      verify: false,
      note: 'Primary model provider. Falls back to Groq, then a deterministic dataset note.',
    },
    GROQ_API_KEY: {
      verify: false,
      note: 'Fallback model provider. Falls back to the deterministic dataset note.',
    },
    ICE_ZAI_MODEL: { verify: false, note: 'Model name, not a credential.' },
    ICE_GROQ_MODEL: { verify: false, note: 'Model name, not a credential.' },
    ICE_AI_RATE_LIMIT_MAX: { verify: false, note: 'Defaults in code.' },
    ICE_AI_RATE_LIMIT_WINDOW_MIN: { verify: false, note: 'Defaults in code.' },
  },
  'ice-scan': {
    ICE_DISCOVERY_AUTO_PUBLISH: {
      verify: false,
      note: 'Publication switch, default false. The rights confirmation gate still applies.',
    },
    // Only platform-injected values are read here: `SUPABASE_SECRET_KEYS`
    // authenticates pg_cron's `apikey` header, and the legacy
    // `SUPABASE_SERVICE_ROLE_KEY` backs the DB client and the server-to-server
    // call to `ice-source-refine`. The AI provider keys stay in
    // `ice-source-refine`. pg_cron stores its key in Vault, never in
    // `cron.job.command`.
  },
  'ice-discovery-triage': {
    ZAI_API_KEY: {
      verify: false,
      note: 'Primary model provider for discovery ranking. Falls back to Groq.',
    },
    GROQ_API_KEY: {
      verify: false,
      note: 'Fallback model provider. The Next action falls back to a deterministic ranker if both fail.',
    },
    ICE_ZAI_MODEL: { verify: false, note: 'Model name, not a credential.' },
    ICE_GROQ_MODEL: { verify: false, note: 'Model name, not a credential.' },
  },
  'ice-source-refine': {
    ZAI_API_KEY: {
      verify: false,
      note: 'Primary model provider for source-line selection. Falls back to Groq.',
    },
    GROQ_API_KEY: {
      verify: false,
      note: 'Fallback model provider. The crawler uses deterministic cleaning if both fail.',
    },
    ICE_ZAI_MODEL: { verify: false, note: 'Model name, not a credential.' },
    ICE_GROQ_MODEL: { verify: false, note: 'Model name, not a credential.' },
    ICE_REFINE_RATE_LIMIT_MAX: {
      verify: false,
      note: 'Per-IP request ceiling for crawler refinement. Defaults in code.',
    },
    ICE_REFINE_RATE_LIMIT_WINDOW_MIN: { verify: false, note: 'Defaults in code.' },
  },
  'walle-refresh': {
    WALLE_REFRESH_TOKEN: {
      verify: false,
      note:
        'ALTERNATE auth path (`x-walle-refresh-token`) for this function. The scheduled workflow ' +
        'authenticates with `Authorization: Bearer <service key>` instead, so nothing in this ' +
        'repository uses it. If it is set in the hosted project it is a second way into a ' +
        'service-role-key function: confirm it is unset, or document the caller that needs it.',
    },
  },
  health: {},
  'data-points': {},
  // Issue #153. Uses only platform-injected values (SUPABASE_URL,
  // SUPABASE_SERVICE_ROLE_KEY) and a public, keyless third-party API
  // (api.mobilize.us), so there is no operator secret to declare. The value the
  // *cron job* needs is the service key, and it lives in Supabase Vault rather
  // than here — see scripts/seed-mobilize-cron.mjs. This entry exists so the
  // completeness check in scripts/check-edge-secrets.mjs recognizes the
  // function directory.
  'sync-mobilize-events': {},
}

/** Secrets shared by more than one function, listed for the docs table. */
export const SHARED = {
  RESEND_API_KEY: ['notify-contact', 'notify-registration', 'crm-broadcast-send'],
  SUPABASE_SERVICE_ROLE_KEY: [
    'notify-contact',
    'search',
    'walle-refresh',
    'wall-e-chat',
    'ice-case-brief',
    'ice-discovery-triage',
    'ice-source-refine',
    'ice-scan',
    'data-points',
  ],
}

/** Flat set of every operator-managed secret, for `supabase secrets list`. */
export const REQUIRED_IN_PROJECT = [
  ...new Set(
    Object.values(FUNCTION_SECRETS).flatMap((secrets) =>
      Object.entries(secrets)
        .filter(([, meta]) => meta.verify)
        .map(([name]) => name)
    )
  ),
];

/** Flat set of every name the code may read, for documentation completeness. */
export const ALL_NAMES = [
  ...Object.keys(PLATFORM_INJECTED),
  ...Object.keys(PLATFORM_INJECTED_PLURAL),
  ...new Set(Object.values(FUNCTION_SECRETS).flatMap((secrets) => Object.keys(secrets))),
];
