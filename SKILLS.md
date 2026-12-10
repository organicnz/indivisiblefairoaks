# Agent Skills — Project Usage Guide

> Upstream skill definitions live in `.agents/skills/<name>/SKILL.md` (and `skills-lock.json` for pinned hashes).
> This file documents **when and how to apply each skill to this specific codebase**.
> Load only the skills relevant to the current task — do not load all of them upfront.

---

## How skills are loaded

Vendored skills are installed via `bunx --bun skills add` from
`vercel-labs/agent-skills`, `vercel-labs/vgpu`, `obra/superpowers`,
`anthropics/skills`, `getsentry/skills` and `github/awesome-copilot`. Their
hashes are pinned in `skills-lock.json`; do not re-install or modify those files.

These five additions cover the workflow gaps around this project: shape the work (`brainstorming`), plan it (`writing-plans`), design it (`frontend-design`), document it (`documentation-writer`) and review it (`security-review`).

License notices: [`.agents/skills/THIRD_PARTY_NOTICES.md`](./.agents/skills/THIRD_PARTY_NOTICES.md).

Three skills are **project-specific**, not vendored, and not in the lockfile:
`cms-editor-and-crm`, `self-hosted-runner-ci`, and `ice-crawl-and-evidence`.
They are written for this codebase and should be edited when an invariant
changes.

```
bunx --bun skills update                # update all to latest
bunx --bun skills experimental_install  # restore from skills-lock.json
```

Do not run `experimental_install` to overwrite local work: nine older vendored skills currently differ from their lock entries, and the CLI reports them as modified. Review those changes before restoring anything.

`bunx --bun`, not `npx`: this project has no Node runtime, and `npx` is npm's
runner. `--bun` forces the package's bin onto Bun's runtime instead of letting
the `#!/usr/bin/env node` shebang those bins carry choose Node.js. `bunx` also
resolves from the project's `node_modules` first, so a locally installed
package is used rather than a registry copy.

The per-skill `SKILL.md` is the trigger definition and entry point.
The per-skill `AGENTS.md` (where it exists) is the full compiled reference — read it for detailed rules and examples.

---

## Skill Index

### `brainstorming`
**Load when:** a new feature or a behavior change has open design choices, before any code is written.

Project-specific context:
- This repository already records its constraints in `AGENTS.md`, `docs/` and the issue. Read those before asking questions; do not reopen a decision they settle.
- **Project override:** the upstream `MUST` applies only when the change has open design choices. A small, clear fix does not need it; load it for ambiguous editor, CMS, newsletter or workflow changes.
- Keep a small design in the issue or PR. Write a durable design under `docs/` only when the change needs a spec that outlives the task.
- The upstream visual companion starts `node server.cjs` and is not supported in this Bun-only repository. Use text sketches or the preview tools; do not run `start-server.sh`.
- After the design is approved, use `writing-plans` for the implementation plan.

Entry: `.agents/skills/brainstorming/SKILL.md`

---

### `writing-plans`
**Load when:** an approved spec or a set of requirements covers a multi-step change.

Project-specific context:
- The skill's default plan location is `docs/superpowers/plans/YYYY-MM-DD-<feature>.md`. Use it for durable plans; keep a short plan in the issue or PR when no durable record is needed.
- Replace the skill's Python examples with this repository's commands: `bun --bun vitest run <file>`, `bun run test`, `bun run typecheck`, `bun run lint:check`, and `bun node_modules/@playwright/test/cli.js test` for e2e.
- **Execution override:** the upstream handoff names `superpowers:subagent-driven-development` and `superpowers:executing-plans`, which are not installed. After plan approval, use the native repo loop: implement each task, run its check, review, and commit. Do not block on the missing skills; the plan header's `REQUIRED SUB-SKILL` line is overridden here.
- Keep one reviewable change per task. Each task ends with a test, a check, and a commit.
- Read `AGENTS.md` for the required build, test and deployment gates before writing the plan.

Entry: `.agents/skills/writing-plans/SKILL.md`

---

### `frontend-design`
**Load when:** building new UI or reshaping an existing visual surface.

Project-specific context:
- The design system is `src/app/globals.css` plus Tailwind. Reuse its color, type and spacing tokens; do not introduce a new typeface or palette without approval.
- The visual editor, overlay, blog, news and newsletter surfaces already have strong interaction patterns. Extend them; do not replace them with a generic landing-page style.
- Pair it with `web-design-guidelines` for accessibility review. Public routes are covered by `e2e/a11y.spec.ts`; the seeded admin suite covers `/admin/crm` and the visual-edit overlay.
- Keep motion, focus states and reduced-motion behavior consistent with the existing surfaces.

Entry: `.agents/skills/frontend-design/SKILL.md`

---

### `documentation-writer`
**Load when:** creating or restructuring a tutorial, how-to, reference page or explanation.

Project-specific context:
- Put project documentation in `docs/`, and link it from `README.md` or `SKILLS.md` where readers will look.
- Follow the existing document's voice and structure. Match the repo's plain-English, active-voice style; do not copy vendored skill text into project docs.
- Use Diátaxis to choose the document type. A one-line correction does not need the full clarify-and-outline workflow.
- Do not edit files under `.agents/skills/` that are pinned in `skills-lock.json`; record project-specific guidance in this file instead.

Entry: `.agents/skills/documentation-writer/SKILL.md`

---

### `security-review`
**Load when:** asked for a security audit, or changing authentication, authorization, RLS, file uploads, sanitization, Edge Functions, secrets or email delivery.

Project-specific context:
- Report only high-confidence findings after tracing the input and the framework guard. Do not pad the report with pattern matches.
- Pair it with `cms-editor-and-crm` for editor and broadcast paths, and `ice-crawl-and-evidence` for the storage bucket and exact-path deletion.
- Review only. Never write test content to the shared production Supabase project, and never run a destructive production command.
- Auth and MFA changes also follow `docs/mfa.md` and the existing auth tests.

Entry: `.agents/skills/security-review/SKILL.md`

---

### `vercel-react-best-practices`
**Load when:** writing, reviewing, or refactoring any React component or Next.js page.

Project-specific context:
- This project uses React 19 and Next.js 16 App Router. Rules in the `async-` and `server-` categories are the highest-value — most pages are Server Components and the primary risk is fetch waterfalls.
- `bundle-barrel-imports`: several component directories use index barrels. Flag them during refactors.
- `rerender-*` rules apply only to Client Components (`'use client'`). Do not apply them to Server Components.
- `client-swr-dedup` does not apply — this project uses TanStack Query, not SWR.

Entry: `.agents/skills/vercel-react-best-practices/SKILL.md`
Full rules: `.agents/skills/vercel-react-best-practices/AGENTS.md`

---

### `vercel-composition-patterns`
**Load when:** designing a new component API, refactoring a component with boolean-prop proliferation, or building anything with shared state across sub-components.

Project-specific context:
- The `architecture-avoid-boolean-props` rule is the most commonly violated pattern here — prefer explicit variant components.
- `react19-no-forwardref`: this project is on React 19, so `forwardRef` is deprecated. Use ref as a plain prop instead.
- Provider-based state patterns apply to the Cart and Wishlist Zustand stores.

Entry: `.agents/skills/vercel-composition-patterns/SKILL.md`
Full rules: `.agents/skills/vercel-composition-patterns/AGENTS.md`

---

### `web-design-guidelines`
**Load when:** asked to review UI, audit accessibility, or check a component against design best practices.

Project-specific context:
- The skill fetches live guidelines from `vercel-labs/web-interface-guidelines`. Internet access required.
- Pair with WCAG contrast checks: `--primary-ink` (#1e3a8a) on white passes AA; raw lime (#D1FF00) on white fails — do not use it for text.
- The a11y regression gate (`e2e/a11y.spec.ts`) uses `@axe-core/playwright` over 12 public routes. `/admin` is excluded from that public-route scan; the seeded admin suite adds axe coverage for `/admin/crm` and the visual-edit overlay. New public routes should be added to that suite.

Entry: `.agents/skills/web-design-guidelines/SKILL.md`

---

### `vercel-react-view-transitions`
**Load when:** adding page transitions, route animations, shared element morphs, or any `<ViewTransition>` work.

Project-specific context:
- The project is on Next.js 16 App Router — do **not** install `react@canary`; React canary is already bundled internally.
- Enable via `experimental.viewTransition: true` in `next.config.ts` before implementing.
- Use `motion` (the `motion` npm package already installed) for complex imperative animations; use `<ViewTransition>` for route/state transitions.
- Directional slides (`nav-forward` / `nav-back` types) are appropriate for page-to-page navigation. Do not use them for tab switches or modal open/close.
- Always add reduced-motion CSS from the skill's `references/css-recipes.md` to `src/app/globals.css`.

Entry: `.agents/skills/vercel-react-view-transitions/SKILL.md`
Full rules: `.agents/skills/vercel-react-view-transitions/AGENTS.md`

---

### `deploy-to-vercel`
**Load when:** deploying the app or creating a preview deployment.

Project-specific context:
- Vercel is **not** the deployment target. Production is the self-hosted Podman
  host behind a Cloudflare tunnel; see
  [`docs/ops/self-hosted-backend.md`](./docs/ops/self-hosted-backend.md). The
  Vercel deploy lane was removed on 2026-12-07.
- Do not add a Vercel deploy step back to CI. The CLI is retained only for the
  read-only env audit.

Entry: `.agents/skills/deploy-to-vercel/SKILL.md`

---

### `vercel-cli-with-tokens`
**Load when:** running Vercel CLI in CI, automating deployments, or managing environment variables via CLI.

Project-specific context:
- `VERCEL_TOKEN` should be in GitHub Secrets only — never in `.env.local` or committed files.
- `VERCEL_PROJECT_ID` and `VERCEL_ORG_ID` are in `.vercel/project.json`.
- There is no Vercel deploy job: production is the self-hosted Podman host ([`docs/ops/self-hosted-backend.md`](./docs/ops/self-hosted-backend.md)), and the CLI job, `vercel.json` and the manual Vercel workflows were removed on 2026-12-07. Token-based CLI usage is limited to `secret-audit.yml` reading the env store, which holds `VERCEL_TOKEN` and `SUPABASE_ACCESS_TOKEN`.

Entry: `.agents/skills/vercel-cli-with-tokens/SKILL.md`

---

### `vercel-optimize`
**Load when:** investigating Vercel bill increases, slow routes, high Function Invocations, or Core Web Vitals regressions.

Project-specific context:
- The project is on the **free tier** with a shared 4hr/30-day Fluid Active CPU pool. Cost sensitivity is high.
- All catalog/content routes use `cacheLife: "hours"` deliberately — do not flag these as optimization opportunities unless moving to Pro.
- Middleware is scoped to `/account`, `/admin`, `/login` only. Do not widen scope.
- Requires Vercel CLI v53+ and a linked directory. Run from the repo root.
- Observability Plus is not enabled on the free tier — the skill will surface this and offer a limited code-only audit path.

Entry: `.agents/skills/vercel-optimize/SKILL.md`

---

### `self-hosted-runner-ci`
**Load when:** editing any `.github/workflows` file, runner setup or health
checks, `next.config.ts` e2e build tuning, Playwright CI concurrency, or
diagnosing queued, cancelled, or `Set up job` failures.

**Project-specific, not vendored.** This one is not pinned in
`skills-lock.json`; it can be edited when the runner contract changes.

Project-specific context:
- `runs-on: [self-hosted, linux]` is the default selector. Do **not** add
  `frontend-runner`, `backend-runner`, `X64`, or `ARM64`; the three ghrunner
  hosts each carry both role labels, so a role pin is a single point of failure.
  The one exception is `ram-4g`, a RAM grade on the fourth host `pool-backend`
  (4 vCPU / 24 GiB), used by the seven heavy jobs; see
  `docs/ci-runners.md` for the list and the per-job reasons. `ram-4g` is
  capacity, not architecture.
- Never switch a job to `ubuntu-latest`, add `actions/setup-node`, or add a V8
  `NODE_OPTIONS` heap cap. The jobs run on Bun, which ignores
  `--max-old-space-size`; the real controls are `experimental.cpus: 1` and
  Playwright `--workers=1`.
- `build-e2e-build` and `build-e2e-test` are split so each gets a fresh 1 GiB
  container; `build-e2e` is the stable aggregate check name. The e2e build
  disables the Turbopack build cache, compression, and the type check; the
  production build keeps all three.
- `runner-health.yml` watches **in-progress job** age (>50 min), not run age,
  because a run can wait 38 minutes in the queue before its first job starts.
- Read `docs/ci-runners.md` before changing a `runs-on:` line or diagnosing a
  queue. A queued job and an unservable selector look identical in the run list.

Entry: `.agents/skills/self-hosted-runner-ci/SKILL.md`
Full context: [`docs/ci-runners.md`](./docs/ci-runners.md)

---

### `writing-guidelines`
**Load when:** reviewing or writing documentation, README updates, in-app copy, or email templates.

Project-specific context:
- The skill fetches live guidelines from `vercel-labs/writing-guidelines`. Internet access required.
- Apply to: `README.md`, `AGENTS.md`, `SKILLS.md`, content in `src/app/` static pages, email templates (`email_templates_v2.json`).
- Do not apply to code comments or type definitions.

Entry: `.agents/skills/writing-guidelines/SKILL.md`

---

### `vgpu`
**Load when:** working with WebGPU rendering, shaders, or the `vgpu` package (installed as a production dependency).

Project-specific context:
- `vgpu` v0.4.0 is installed. The skill was generated against v0.3.1 — minor version gap, API is stable.
- Installed in `.agents/skills/vgpu/`, same root as all other skills.
- Use `bunx --bun vgpu docs cat <symbol>` to load specific API docs on demand. Do not read the full skill upfront.
- Entry point for this project: `vgpu/client` for browser-side canvas rendering.

Entry: `.agents/skills/vgpu/SKILL.md`

---

### `vercel-react-native-skills`
**Not applicable.** This is a web-only project. The skill is installed for reference but should never be loaded.

---

### `cms-editor-and-crm`
**Load when:** touching `src/components/admin/content/`, `src/components/admin/crm/`, `src/lib/blocks/`, `src/lib/actions/content.ts`, `src/lib/actions/crm.ts`, `src/lib/sanitize.ts`, `src/lib/trusted-links.ts`, `src/lib/own-media.ts`, `src/lib/image-size.ts`, `src/lib/__tests__/supabase-mock.ts`,
`supabase/functions/_shared/broadcast.ts`, `supabase/functions/crm-broadcast-send/`, the
unsubscribe route, a coverage threshold in `vitest.config.mts`,
`src/components/layout/Header.tsx`, or `e2e/mobile-navigation.spec.ts`
(the drawer focus trap lives there now — §32).

**Project-specific, not vendored.** Unlike the skills above, this one is written
for this codebase and is not pinned in `skills-lock.json` — so it *can* be edited,
and it should be when an invariant changes.

It exists because the failure modes here are invisible to review and to unit
tests:

- A new block type that serializes to markup `sanitizeWPContent` strips looks
  perfect in the editor and vanishes on publish.
- Autosave that hardcodes a publish state quietly takes a live page offline.
- `storage.remove()` without a reference check is a data-loss event.
- A `CHECK` constraint that disagrees with the code is invisible to any test that
  mocks the Supabase client. `crm_broadcasts.status` omitted `'queued'`, so
  **no broadcast had ever been sent**, and unit tests were green throughout.
- A test run that emails the chapter admins from a system they are not operating.
- A **narrowing guard written as a conjunction over two nullable columns** looks
  unconditional and is not: `test_only === true && typeof test_recipient === 'string'`
  evaluated false for a `test_only` row whose address was never written, and the
  sender then mailed every opted-in contact.
- A **limit enforced by counting** cannot tell "this is all of them" from "this is
  all I was allowed to look at". The recipient ceiling compared against a pager
  that could return at most exactly the ceiling, so the refusal was dead code and
  a 12,000-person audience went out as 5,000.
- A **duplicated allowlist** drifts silently. The trusted-domain rule was three
  copies; the editor's was eleven domains narrower than the sanitizer's, and it
  told authors their links would be removed when they would not have been.
- A **file outside the coverage `include` list** cannot fail a gate. `crm.ts` was
  in no threshold at all, which is how both of the two above shipped.
- **A file inside it can still turn the gate red**, because a bare `statements: 90`
  is checked against the aggregate. `image-size.ts` entered at 86% branches and
  dropped everything-else to 89.86% with every test green. Cover the new file;
  never widen an exclusion to make room for it.
- **A keystroke reaches the DOM instantly and the model on a debounce**, so
  anything reading the model inside that window reads a document that never
  existed. Type-then-Enter silently deleted the paragraph the caret had just
  moved into, and a **single-block test cannot see it** — with one block, one
  timer and one flush, the stale closure is correct by accident.
- **A dimension nobody measured is a layout shift on every page load.** An image's
  `width` / `height` were in the model and the serializer from the start and
  populated by nothing. The sanitizer's `img` allowlist then became a
  *correctness* dependency rather than a tidy list, because it is the only route
  those attributes take to the reader.
- **A guard that fails closed on legitimate input is still broken, and one nobody
  can see reads as protection.** A POSIX character class inside a JavaScript
  character class is a literal string of letters — which made the self-test
  recipient check reject `alice@example.com`. It also lived only in the Edge
  Function, so no test runner could reach it.
- **A GET that writes is a mass-unsubscribe waiting for a link scanner.** Corporate
  mail security products fetch every URL in an inbound message. The unsubscribe
  route wrote the opt-out on GET while documenting that GET only rendered a
  confirmation.
- **Offset paging without a total order double-sends.** `.range()` with no
  `.order()` — so a contact who opted out mid-send was mailed twice, and a
  concurrent insert silently skipped someone.
- **Last-write-wins on the one surface whose job is to look after written work.**
  Two organizers on one page, and the second save discarded the first one's
  afternoon with no signal. The fix is a precondition, and a precondition has two
  silent failure modes: `.eq(col, null)` matches *nothing* in PostgREST, so a
  nullable-version guard written that way fires against pages nobody touched; and
  generating the new version in JavaScript instead of returning the row's means
  the author's own next autosave conflicts with themselves.
- **A hand-rolled Supabase mock diverges from the real client in both
  directions.** One narrower than reality fails on correct code; one wider passes
  on code that would 4xx. And a stub that returns whatever a test told it to
  cannot distinguish "matched the right row" from "matched a row" — the reference
  check in `content-media.test.ts` could have queried nothing at all and still
  passed, until the suite gained a *negative* case with rows that exist and do
  not mention the file.
- **A gate that is sometimes red is not a gate.** The block round-trip property
  suite sat at Vitest's 5s default once coverage instrumentation was on, and
  failed intermittently. That trains people to re-run until green.

Entry: `.agents/skills/cms-editor-and-crm/SKILL.md`
Full context: [`docs/content-editor.md`](./docs/content-editor.md), [`docs/crm-operations.md`](./docs/crm-operations.md)

---

### `ice-crawl-and-evidence`
**Load when:** touching `src/lib/ice-crawl*.ts`,
`src/app/api/ice-crawl/run/route.ts`, the `ice_crawl_*` tables or migrations,
the DOJ source, the `ice-evidence` bucket, or the crawl schedule in
`scripts/seed-ice-alert-cron.mjs`.

**Project-specific, not vendored.** It is not pinned in `skills-lock.json`; it
can be edited when an invariant changes.

Project-specific context:
- A scheduled tick has 35 seconds inside a 60-second function. `MAX_TICK_PAGES`
  is a runaway guard; the deadline is the budget. Do not widen the 12-page DOJ
  window to reach older releases.
- The DOJ cursor is one URL in `ice_crawl_frontier` for the next page. A drained
  window saves `highest parsed page + 1`; the next tick expands a lone page at
  or beyond 12 back into a 12-page window. There is no numeric cursor column.
- DOJ relevance matches title and teaser only. The API is department-wide; an
  empty relevance list returns nothing, not the unfiltered feed.
- Current evidence paths are `ice-evidence/<source_id>/<dedupe_key>.webp`.
  Pre-fix paths have a `<page_id>/` segment and are valid where a row references
  them. An orphan is an object with no exact `storage_path` row, not merely a
  pre-fix shape.
- Delete exact paths through the Storage API, never a folder or
  `storage.objects` directly. Re-query the exact candidate paths immediately
  before deletion and abort on any row.
- The completed 2026-11-26 audit removed 27 orphan objects / 973,674 bytes and
  kept 10 referenced pre-fix objects. The row count was unchanged.

Entry: `.agents/skills/ice-crawl-and-evidence/SKILL.md`
Full runbook: [`docs/ice-source-crawl.md`](./docs/ice-source-crawl.md)

---

## Quick trigger reference

| Task | Load |
|---|---|
| New feature or open design choices | `brainstorming` |
| Approved spec for a multi-step change | `writing-plans` |
| New UI or visual redesign | `frontend-design`, `web-design-guidelines` |
| New or restructured documentation | `documentation-writer`, `writing-guidelines` |
| Security audit, auth, RLS, uploads or sanitizer | `security-review` |
| Write/refactor a React component | `vercel-react-best-practices`, `vercel-composition-patterns` |
| **Content editor, CRM, or anything that can send email** | **`cms-editor-and-crm`** |
| **ICE crawler, DOJ cursor, or `ice-evidence`** | **`ice-crawl-and-evidence`** |
| **CI workflow, runner, or e2e build tuning** | **`self-hosted-runner-ci`** |
| Add page/route animation | `vercel-react-view-transitions` |
| UI or a11y audit | `web-design-guidelines` |
| Deploy or preview | `deploy-to-vercel` |
| CI / token-based CLI | `vercel-cli-with-tokens` |
| Vercel cost/perf investigation | `vercel-optimize` |
| Docs or copy review | `writing-guidelines` |
| WebGPU / shader work | `vgpu` |
