# [ARCHIVED] Deliverables Summary — Indivisible Fair Oaks

> **Archived — historical delivery snapshot, not maintained.** The counts and
> product details below are from the original summary phase. The runner table
> and CI/CD section were refreshed for the hosted topology before this file
> was archived; they are preserved as recorded, not live status. Current policy
> lives in [`docs/ci-runners.md`](./ci-runners.md); current counts and status
> come from CI.

## Edge Functions
At the snapshot, all 5 Supabase edge functions were deployed and verifiable:
- `health` — liveness probe with DB status check
- `notify-contact` — contact form email delivery (atomic claim, 20/10min volume cap)
- `search` — full-text search with circuit breaker, rate limiting, spam filtering, analytics
- `checkout` — Stripe checkout session creation (cart validation, promo codes, user resolution)
- `webhook` — Stripe webhook handler (order fulfillment, idempotent creation, admin notifications)

Shared modules: `_shared/spam.ts`, `_shared/shipping.ts`

## Runner Workflows
| Workflow | Runner | Purpose |
|---|---|---|
| `.github/workflows/ci.yml` | `ubuntu-24.04-arm` (`Lint & Types`), `ubuntu-latest` (all other jobs) | Lint, types, tests, build, E2E, Vercel observation |
| `.github/workflows/runner-health.yml` | `[self-hosted, linux]` | Runner health monitoring; queues while the fleet is empty |
| `.github/workflows/supabase.yml` | `ubuntu-latest` | **Dedicated SB delivery** — edge functions + migrations + verification |

Canonical project: https://supabase.com/dashboard/project/<project-ref>/

## E2E Test Coverage (snapshot: 15 files, 163 tests passing)
- `edge-functions.spec.ts` — proves all 5 functions deployed (4xx=alive, 404=not deployed)
- `contact.spec.ts` — delivery status, sender copy, honeypot protection
- `cart-checkout.spec.ts` — cart flow, add-to-bag, checkout with real products
- `search.spec.ts` — XSS sanitization, no-results handling, query sanitization
- `a11y.spec.ts`, `core-journeys.spec.ts`, `api-health.spec.ts`

## CI/CD
At the snapshot, a push to `main` triggered:
1. Lint & Types (Biome + oxlint + tsrs + workflow security)
2. Unit Tests + Coverage
3. Build + E2E (build, four shards, aggregate)
4. Vercel deployment confirmation
5. Supabase edge function delivery + verification (`supabase.yml`)

At the snapshot, delivery jobs ran on GitHub-hosted runners: `ubuntu-latest`
(x64), with `Lint & Types` on `ubuntu-24.04-arm` for linux-arm64 coverage.
`Runner Health` was the only self-hosted workflow and probed the fleet itself.
See [`docs/ci-runners.md`](./ci-runners.md) for current policy.

## Code Quality (snapshot counts)
- 163 tests passing across 15 test files
- Coverage: 95.55% (threshold: 90%)
- Lint: 0 errors, 5 warnings (pre-existing)
- TypeScript: typecheck passes
- Build: Next.js 16.3.2 production build green
- No console.log in committed code
- `sanitizeWPContent` wraps all Supabase CMS content before render
- `isSpamContent` shared across edge functions and Next.js app

## Delivered Files
- `supabase/functions/_shared/shipping.ts` — shared shipping module
- `supabase/functions/health/index.ts`
- `supabase/functions/notify-contact/index.ts`
- `supabase/functions/search/index.ts`
- `supabase/functions/checkout/index.ts`
- `supabase/functions/webhook/index.ts`
- `supabase/functions/_shared/spam.ts`

## Vercel Conservation Mode
At the snapshot, settings followed AGENTS.md:
- `cacheLife: "hours"` across catalog/content
- Middleware scope: `/account`, `/admin`, `/login` only
- Image quality: 75, 31-day CDN TTL
- Logo served unoptimized
- Sitemap: fully static
- Rate limits: checkout 10/min/IP, contact 3/10min/IP