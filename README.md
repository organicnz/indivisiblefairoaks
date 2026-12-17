# Indivisible Fair Oaks-Carmichael

[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Database-green?logo=supabase)](https://supabase.com/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-38B2AC?logo=tailwind-css)](https://tailwindcss.com/)

Platform for [Indivisible Fair Oaks-Carmichael](https://indivisiblefairoaks.org) — a grassroots democracy organization in Fair Oaks & Carmichael, CA. Migrated from Google Sites to a headless Next.js 16 stack.

---

## Stack

| Layer | Technology |
|---|---|
| Runtime | Bun ≥1.4.4 — **no Node.js anywhere** (server, build, type check, tests, scripts) |
| Frontend | Next.js 16.4 · App Router · React 19 · React Compiler (experimental native Rust; measured in [`benchmarks/react-compiler/`](./benchmarks/react-compiler/)) · tsrs (TypeScript 7 in Rust) |
| Backend | Supabase (PostgreSQL · Auth · Storage · Edge Functions) |
| Commerce | Catalog only — no online checkout |
| Styling | Tailwind CSS 4 (native `@theme`, no config file) |
| State | Zustand · TanStack Query |
| Quality | Biome 2 · oxlint · Vitest · Playwright + `@axe-core/playwright` |
| Deploy | Self-hosted Podman host behind a Cloudflare tunnel ([docs/ops/self-hosted-backend.md](./docs/ops/self-hosted-backend.md)) |

---

## Features

### Visual Composer & Pro In-Context Page Builder
A modern, in-context visual editor allowing direct on-canvas editing and deep element customization:
- **In-Context Direct Editing**: Edit live page text, headings, buttons, and layouts directly on the canvas without leaving the public view.
- **Visual Composer Inspector (`⌘E`)**:
  - **Multi-Column Grid Engine**: 1-click responsive row layouts (50/50, 33/33/33, 25/25/25/25, 66/33, 33/66) with custom column gutters, alignment, and mobile order inversion.
  - **Section Atmosphere & Dividers**: Dynamic top/bottom SVG cutouts (diagonal slants, triangle transitions, arch headers, civic gold horizons), backdrop blur, fixed-scroll parallax (`bg-fixed`), and contrast tint overlays.
  - **Interactive 2D CSS Box Model**: Visual margin and padding scrubbers with side-linking, live box visualization, and instant feedback.
  - **Instant Element Morphing**: Convert blocks seamlessly between headings, paragraphs, callouts, quotes, bullet lists, action buttons, and code blocks while preserving content.
  - **Typography & Effects Studio**: Civic underlines, drop shadows, letter spacing, CSS filter studio (blur, brightness, contrast, saturation, sepia, hue-rotate), and 3D transforms (rotate, scale, skew).
  - **1-Click Civic Presets**: Instant application of patriotic, civic, and high-contrast design system presets.
- **Block Library & Templates (`⌘⇧E`)**: Pre-built civic sections (hero banners, action callouts, newsletter signups, coalition showcases, stats grids).
- **Page Navigator & Tree (`⌘7`)**: Visual hierarchical page outline for instant reordering and block selection.
- **Auditor & Version Control**: Integrated Page A11y Auditor (WCAG contrast & ARIA checks), Civic Ghostwriter AI assistant, time-machine undo/redo (`⌘Z` / `⌘⇧Z`), and side-by-side visual diff before persisting to Supabase CMS.

### Civic CRM & Engagement Platform
- **Constituent Management**: Complete contact list, tag segmentation, engagement scoring, and activity history.
- **Broadcast Composer**: Multi-channel email broadcast builder with responsive device preview frames (desktop, tablet, mobile) powered by Resend.
- **Task Tracking & Operations**: Volunteer assignment, outreach pipelines, and civic workflow coordination.

### Unified Domain Architecture
- **Strict Domain Contracts**: Centralized domain interfaces in `src/types/visual-composer.ts`, `src/types/crm.ts`, `src/types/content-media.ts`, and re-exported through `src/types/unified.ts`.
- **Zero Drift**: Type-safe synchronization between Supabase database schemas, server actions, and frontend visual components.

---

## Getting Started

### Prerequisites
- Bun ≥1.4.4
- A Supabase project with migrations applied (see `supabase/migrations/`)

### Install
```bash
bun install
```

### Environment
Copy `.env.local` and fill in your values:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
NEXT_PUBLIC_SITE_URL=http://localhost:3031
```

### Commands
```bash
bun run dev          # dev server on :3031 (Turbopack) — runs on Bun
bun run build        # production build — runs on Bun
bun run start        # production server on :3031 — runs on Bun
bun run lint         # Biome + oxlint (auto-fix)
bun run lint:check   # lint without writing
bun run format       # Biome format (auto-fix)
bun run check:ci     # Biome + oxlint (no writes)
bun run typecheck        # type check (`tsrs` — TypeScript 7 in Rust, no Node)
bun run typecheck:watch  # live watch mode (`tsrs --watch`)
bun run typecheck:stats  # Rust compiler telemetry & diagnostics (`tsrs --extendedDiagnostics`)
bun run test         # Vitest unit suite (single run)
bun run test:watch   # Vitest in watch mode
bun run test:e2e     # Playwright suite
bun run test:coverage
bun run types:generate  # regenerate Supabase types (needs SUPABASE_ACCESS_TOKEN)
bun run types:check     # verify generated types; skips locally without a token
bun run types:check:static  # compare migrations to generated types offline
```

### React Compiler measurement

The compiler is measured on the historical ICE map, not assumed: about 70%
less script work per city select/clear cycle, no measurable click-to-settled
improvement, and +7% raw client JavaScript. The method, both matched sessions
and the reproduction command are in
[`benchmarks/react-compiler/`](./benchmarks/react-compiler/).

> **The runtime is Bun.** There is no Node.js in this project — not for the
> Next.js server, not for the build, not for the type checker, not for
> Playwright, not for the scripts. See "The runtime is Bun" in `AGENTS.md` for
> what makes that work, and for what it costs.

### Mobile web/PWA validation

The default Playwright run uses the locally available Chromium project and
includes narrow, landscape, drawer, and header-clearance checks. Optional
real-device browser profiles are opt-in so ordinary local runs do not require
extra browser downloads:

```bash
bun node_modules/@playwright/test/cli.js install webkit chromium
PW_MOBILE_BROWSERS=1 bun run test:e2e
```

This repository intentionally remains a Next.js mobile web/PWA, not a native
iOS or Android application. The manifest and safe-area contracts improve
installable mobile web behavior; native shells, push plumbing, and offline
service-worker behavior are outside the current boundary.

---

## CI/CD

- **Runner**: self-hosted ghrunner pool. Light jobs use `[self-hosted, Linux]`; the heavy jobs (`Tests & Coverage`, `Production build`, `Build + E2E`) and `Lint & Types` request the `ram-4g` memory tier on the 24 GiB ARM64 `pool-backend` host, and `Lint & Types` also requests `ARM64` so the linux-arm64 path (zizmor's ARM64 asset, `tsrs`, Biome, oxlint) is exercised. `schema-check-trusted.yml` and `auto-assign-issues.yml` stay on `ubuntu-latest` because the pool does not admit their `pull_request_target`, `workflow_run` and `issues` events. Pool runners are ephemeral, so an empty Actions runner list between jobs is normal. See [`docs/ci-runners.md`](./docs/ci-runners.md).
- **On push to `main`**: `ci.yml` runs lint → types → unit + coverage → build → Playwright e2e, then the aggregate `Build + E2E` check. `supabase.yml` is manual-only (`workflow_dispatch`) and exists to repair the retained hosted rollback project; production functions, migrations and cron run on the Omarchy host and deploy through `scripts/deploy-host.sh`. There is **no deployment job** in GitHub Actions: the app is served from the self-hosted Podman host behind the Cloudflare tunnel ([`docs/ops/self-hosted-backend.md`](./docs/ops/self-hosted-backend.md)); the hosted deploy lane was removed on 2026-12-07.
- **Scheduled**: `runner-health.yml` hourly, `walle-refresh.yml` at 04:17 UTC, `secret-audit.yml` at 04:37 UTC, `supabase-type-freshness.yml` at 05:17 UTC, `dependency-audit.yml` at 05:23 UTC. Deliberately staggered off `:00` to avoid queue contention. The dependency audit is the time half of the vulnerability gate: an advisory published against a package already in `bun.lock` changes the answer without a commit, so the same ratchet runs nightly. There is no nightly compatibility workflow; `scripts/ai-review.mjs` is unreferenced.
- **Pre-commit**: 42 lefthook guards — secrets, migration/RLS/`SECURITY DEFINER` checks, static migration↔generated-type consistency (blocking against a checked-in baseline; no token or network), Biome, oxlint, typecheck, four env-contract checkers, lockfile pairing, and `playwright test --list` (spec parse only, no browsers). Guard bodies live in `scripts/hooks/*.mjs`. With `SUPABASE_ACCESS_TOKEN` configured, a committed migration regenerates `src/types/supabase.ts` only after it is recorded as applied; without the token, or before the migration is applied, the hook skips cleanly. After applying migrations, `supabase.yml` verifies the generated file is current.
- **Pre-push**: lint → unit → typecheck → coverage → production build → peer-deps, then the **Playwright e2e delivery gate** when the push range touches runtime surfaces (`src/`, `e2e/`, `public/`, `supabase/`, configs, lockfile). Docs-only pushes skip e2e. Bypass: `LEFTHOOK_EXCLUDE=e2e git push`.

---

## Key Directories

```
src/
  app/            # Next.js App Router pages and API routes
  components/     # Shared UI components
  lib/            # Supabase client, Zustand stores, utilities
supabase/
  migrations/     # Ordered SQL migration files
  functions/      # Edge Functions (notify-contact, etc.)
e2e/              # Playwright specs (a11y, nav, link-integrity)
scripts/          # Bun utilities (gen-types, ai-review, etc.)
```

---

## Documentation

- **[AGENTS.md](./AGENTS.md)** — architecture guide, coding rules, deferred upgrades, and agent skill index. Primary reference for AI agents and new contributors.
- **[SKILLS.md](./SKILLS.md)** — project-specific usage guide for each installed agent skill.
- **[docs/secrets-and-config.md](./docs/secrets-and-config.md)** — the configuration stores (host `.env.local`, Supabase edge secrets, GitHub Actions, Vault) and which value belongs in each.
- **[docs/ci-secrets.md](./docs/ci-secrets.md)** — GitHub Actions inventory, and why `NEXT_PUBLIC_*` is a variable not a secret.
- **[docs/ci-runners.md](./docs/ci-runners.md)** — the hosted runner map, the retired fleet's diagnostic history, and why a green runner list is not evidence a job ran.
- **[docs/content-editor.md](./docs/content-editor.md)** — the block editor: model, autosave, undo, revisions, preview, and the invariants behind them.
- **[docs/editor.md](./docs/editor.md)** — the shared plain/email editorial family: grapheme limits, caret-preserving emoji insertion, picker behavior, and the surfaces that use it.
- **[docs/crm-operations.md](./docs/crm-operations.md)** — the broadcast state machine, what keeps test traffic out of real inboxes, and recovery from a stuck send.
- **[docs/ice-source-crawl.md](./docs/ice-source-crawl.md)** — the approved-source crawler, the DOJ resumable cursor, and the audit/cleanup runbook for the private `ice-evidence` bucket.
- **[docs/apex-cutover-runbook.md](./docs/apex-cutover-runbook.md)** — moving from `test.` to the apex, with verification and rollback.

---

&copy; 2026 Indivisible Fair Oaks-Carmichael. Built for the movement.
