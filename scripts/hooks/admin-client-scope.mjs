#!/usr/bin/env bun
/**
 * Admin client scope guard.
 *
 * createAdminClient() bypasses Row Level Security entirely. It must only
 * appear in the explicitly audited files below. Any new usage outside this
 * allowlist is a potential data exposure and requires a security review.
 *
 * Current allowlist (from audit):
 *   src/app/admin/         — admin dashboard (is_admin check required)
 *   src/app/api/webhooks/  — provider webhooks (server-to-server, no user session)
 *   src/app/products/page.tsx — public product listing (read-only, no write)
 *   src/app/account/page.tsx  — profile fetch with user-id scoping
 *   src/lib/admin-auth.ts     — admin-only chokepoint: verifies is_admin
 *                              BEFORE issuing the admin client, then hands
 *                              it only to /admin routes and actions.
 *   src/lib/admin-api-auth.ts — JSON-route counterpart of admin-auth: checks
 *                              the session, MFA step-up and is_admin before
 *                              issuing the client. The service client is used
 *                              only for that profile read; writes continue on
 *                              the session client so RLS remains a second
 *                              check.
 *   src/app/api/crm/unsubscribe/ — public RFC 8058 landing zone: no user
 *                              session exists; token is an unguessable
 *                              per-contact UUID, update is idempotent and
 *                              rate-limited (20/10min/IP). Read + opt-out
 *                              write only — cannot escalate or exfiltrate.
 *   src/app/api/newsletter/confirm/ — public double opt-in landing zone: no
 *                              user session exists; token is an unguessable
 *                              per-contact UUID, GET is read-only and POST
 *                              requires both that token and an explicit human
 *                              confirmation. Rate-limited (20/10min/IP); the
 *                              write is scoped to that contact and can only
 *                              set newsletter consent fields.
 *   src/app/news/actions.ts   — public Action Alerts subscriber landing zone:
 *                              no user session exists for anonymous visitors.
 *                              Strict honeypot defense, input sanitization,
 *                              IP rate limiting (5/10min). Targeted upsert to
 *                              crm_contacts and note append to crm_activities
 *                              only — cannot escalate or exfiltrate.
 *   src/lib/actions/mfa-recovery.ts — recovery-code actions. Every entry
 *                              point authenticates first and always takes the
 *                              user id from the verified session, never from
 *                              the caller. Generation requires AAL2 and a
 *                              verified TOTP factor; redemption requires an
 *                              unused code whose hash matches. The table has
 *                              RLS with no client policies, so the service
 *                              role is the only reader; only hashes are stored.
 *   scripts/hooks/admin-client-scope.mjs — this guard mentions the admin
 *                              client symbol in its own source; it is a build
 *                              check, never shipped, and constructs no client.
 *   src/lib/actions/email-mfa.ts — app-owned email MFA. Every entry point
 *                              calls `getUser()` and takes the user id from
 *                              that session, never from the caller. The admin
 *                              client reaches only the user's own challenge and
 *                              proof rows (service-role-only tables) and the
 *                              user's `app_metadata`; codes and proof tokens are
 *                              stored only as SHA-256 hashes. Enrolling a second
 *                              factor beside an existing authenticator requires
 *                              an already-verified factor, and disabling the only
 *                              admin factor is refused. A proof is scoped by RLS
 *                              to the same user and Supabase `session_id`.
 *
 * Test files are excluded, and the reasoning is narrow rather than
 * convenient. A file under `__tests__` is never shipped, so it cannot
 * bypass RLS in production; and the only way the symbol appears in one
 * is as the *name* of a `vi.mock('@/lib/supabase-server', …)` factory
 * — which is the thing that stops the real privileged client from ever
 * being constructed. Flagging that is a false positive on the exact
 * pattern that makes a test safe.
 *
 * Residual risk, stated: a test that called the *real*
 * `createAdminClient()` would need live credentials in the test
 * environment, and none are injected — `env.ts` validates on import and
 * the server-only key is absent. The same `__tests__` exclusion is
 * already used by `suppress-count` below, so this follows an existing
 * precedent rather than inventing one.
 *
 * `src/lib/crm-tag-scan.ts` is on the allowlist because it is the cached
 * half of `getCRMExistingTags`. The exported `getCachedCRMTags()` takes no
 * arguments and builds its own service-role client; it is reachable only
 * from `getCRMExistingTags` in `actions/crm.ts`, which calls
 * `requireAdmin()` first. The cache key is the arguments (none), so the
 * entry is the same for every admin and the tags are the same for every
 * admin. The scan reads `crm_contacts.tags` only — no writes, no
 * user-scoped data.
 *
 * `src/app/api/auth/registration-context/route.ts` is on the allowlist because
 * it is the only writer of `registration_contexts`: that table has RLS enabled
 * with no anon/authenticated policies, and the public route inserts a bounded,
 * zod-validated row with `ON CONFLICT DO NOTHING` (never reads or updates).
 * The context feeds the admin-only new-registration notification.
 */

const ALLOWLIST =
  'src/app/admin/|src/app/api/auth/registration-context/|src/app/api/webhooks/|src/app/api/crm/unsubscribe/|src/app/api/newsletter/confirm/|src/app/news/actions.ts|src/app/account/page.tsx|src/lib/supabase-server.ts|src/lib/admin-auth.ts|src/lib/admin-api-auth.ts|src/lib/crm-tag-scan.ts|src/lib/actions/mfa-recovery.ts|src/lib/actions/email-mfa.ts|scripts/hooks/admin-client-scope.mjs';

const files = process.argv.slice(2);
const violations = [];

for (const file of files) {
  if (file.includes('__tests__')) continue;

  let content;
  try {
    content = await Bun.file(file).text();
  } catch {
    continue;
  }

  if (!content.includes('createAdminClient')) continue;
  if (new RegExp(ALLOWLIST).test(file)) continue;

  violations.push(`  ${file}`);
}

if (violations.length > 0) {
  console.log('');
  console.log('✖  createAdminClient() used outside approved scope:');
  for (const v of violations) console.log(v);
  console.log('');
  console.log('   createAdminClient bypasses Row Level Security entirely.');
  console.log('   Use createServerClient() for user-scoped operations.');
  console.log('');
  console.log('   If this usage is intentional, add the file to the ALLOWLIST');
  console.log('   in scripts/hooks/admin-client-scope.mjs with a security review comment explaining why.');
  console.log('');
  process.exit(1);
}
