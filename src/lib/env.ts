import { z } from 'zod';

// Public vars are validated in BOTH environments (they are inlined by Next.js
// into the client bundle). Server-only secrets are added to the schema on the
// server — they are never inlined, so a client import must not reference them.
const isClient = typeof window !== 'undefined';
const skipValidation = process.env.NEXT_SKIP_ENV_VALIDATION === '1';

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .url()
    .default(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1)
    .default('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder'),
  NEXT_PUBLIC_SITE_URL: z.string().url().default('https://indivisiblefairoaks.org'),
  // Sentry error monitoring (indivisiblefairoaks-web project). Optional with
  // no default: absent means the SDK never initialises, which is how local dev
  // and the CI/e2e builds stay quiet — neither may file events against the
  // production project. Production builds get the real DSN from the host
  // environment; see scripts/env-contract.mjs. The .catch swallows empty and
  // malformed values to undefined (same precedent as RESEND_API_KEY) so a
  // half-filled .env.local disables Sentry instead of failing validation.
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional().catch(undefined),
  // PostHog event analytics (project API key, `phc_…`). Optional with no
  // default, exactly like the Sentry DSN above: absent means `src/lib/posthog.ts`
  // never imports the SDK, which is how local dev, CI and the e2e bundle stay
  // quiet — none of them may file events against the production project. Public
  // by construction, because the client SDK ships it in the bundle.
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: z.string().min(1).optional().catch(undefined),
  // Web Push public key. Optional: absent disables the phone-alert button while
  // email surge alerts keep working. Safe to inline; the private half stays on
  // the server.
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(1).optional().catch(undefined),
});

const serverSchema = publicSchema.extend({
  // Build identity, inlined by `next.config.ts`'s `env` block. These are not
  // runtime variables — nothing by these names exists in the deployment's
  // environment — so the spread below has to name them to have Next replace
  // them with the build-time values.
  DEPLOYMENT_COMMIT_SHA: z.string().min(1).default('unknown'),
  DEPLOYMENT_BUILT_AT: z.string().min(1).default('unknown'),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  // Server-side origin of the local data gateway. Optional so a local dev
  // checkout can keep using the public proxy, but the host build sets it so
  // server reads never leave the machine.
  SUPABASE_INTERNAL_URL: z.string().url().optional().catch(undefined),
  // Contact notifications: test/ops overrides (defaults are derived in-code).
  CONTACT_FUNCTION_URL: z.string().url().optional(),
  // Background broadcast sender. Required before a chapter-wide send will work;
  // without it sendCRMBroadcast fails the broadcast rather than trying to deliver
  // several thousand messages inside a request that cannot survive them.
  CRM_BROADCAST_FUNCTION_URL: z.string().url().optional(),
  CONTACT_SUBMISSION_TEST_MODE: z.literal('1').optional(),
  NEXT_E2E_BUILD: z.literal('true').optional(),
  CONTACT_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  // Existing Z.AI provider used by the ICE case brief. Optional: the source
  // crawler falls back to deterministic extraction when it is absent.
  ZAI_API_KEY: z.string().min(1).optional().catch(undefined),
  // Discovery intake publishes nothing by default. When explicitly set to
  // `true`, newly admitted discovery rows are submitted for publication, but
  // the human rights confirmation is still required before any public read can
  // see them.
  ICE_DISCOVERY_AUTO_PUBLISH: z.enum(['true', 'false']).optional().catch(undefined),
  // Resend email delivery
  RESEND_API_KEY: z.string().min(1).optional().catch(undefined),
  // Verifies Resend webhook signatures on /api/webhooks/resend. Optional at
  // build time: the route validates explicitly and answers 400 when absent, so
  // preview builds without it stay green.
  RESEND_WEBHOOK_SECRET: z.string().min(1).optional().catch(undefined),
  RESEND_FROM_EMAIL: z.string().min(1).optional().default('contact@indivisiblefairoaks.org'),
  // The chapter's inbox: CRM reply-to and the destination for contact-form
  // notifications. Optional, defaulting to the same address in code.
  ADMIN_ORDER_EMAIL: z.string().email().optional().catch(undefined),
  // Web Push VAPID private half and subject. Both optional so a deployment
  // without push still serves email alerts; the sender refuses cleanly when
  // they are absent.
  VAPID_PRIVATE_KEY: z.string().min(1).optional().catch(undefined),
  VAPID_SUBJECT: z.string().min(1).optional().default('mailto:contact@indivisiblefairoaks.org'),
  // Bearer token for the pg_cron -> /api/ice-rapid/notify request. Optional:
  // without it the route answers 503 rather than accepting an unauthenticated
  // send request.
  CRON_SECRET: z.string().min(16).optional().catch(undefined),
});

const schema = isClient ? publicSchema : serverSchema;

type EnvValue = z.infer<typeof serverSchema>;

// Bundlers only inline dotted member accesses into the client bundle; a
// spread is opaque there, where `process.env` is an empty stub — every public
// var would arrive undefined and validation would explode at module scope.
// So on the client we pick each public var explicitly; on the server the full
// env is available and a spread is safe.
const rawEnv: Record<string, string | undefined> = isClient
  ? {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
      NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
      NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    }
  : {
      ...process.env,
      // Named explicitly because the build-time `env` block in `next.config.ts`
      // inlines these two member expressions; a spread is opaque to that
      // replacement, so without these lines the health route would always
      // report the schema defaults.
      DEPLOYMENT_COMMIT_SHA: process.env.DEPLOYMENT_COMMIT_SHA,
      DEPLOYMENT_BUILT_AT: process.env.DEPLOYMENT_BUILT_AT,
    };

export const env: EnvValue = skipValidation
  ? (rawEnv as unknown as EnvValue)
  : (schema.parse(rawEnv) as EnvValue);
