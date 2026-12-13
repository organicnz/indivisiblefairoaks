# Agent Skills — Project Usage Guide

> Upstream skill definitions live in `.agents/skills/<name>/SKILL.md` (and `skills-lock.json` for pinned hashes).
> This file documents **when and how to apply each skill to this specific codebase**.
> Load only the skills relevant to the current task — do not load all of them upfront.

---

## How skills are loaded

Vendored skills are installed via `bunx --bun skills add` from
`obra/superpowers`, `anthropics/skills`, `getsentry/skills` and
`github/awesome-copilot`. Their hashes are pinned in `skills-lock.json`; do not
re-install or modify those files.

These five cover the workflow gaps around this project: shape the work
(`brainstorming`), plan it (`writing-plans`), design it (`frontend-design`),
document it (`documentation-writer`) and review it (`security-review`).

License notices: [`.agents/skills/THIRD_PARTY_NOTICES.md`](./.agents/skills/THIRD_PARTY_NOTICES.md).

Three skills are **project-specific**, not vendored, and not in the lockfile:
`cms-editor-and-crm`, `self-hosted-runner-ci`, and `ice-crawl-and-evidence`.
They are written for this codebase and should be edited when an invariant
changes.

```
bunx --bun skills update                # update all to latest
bunx --bun skills experimental_install  # restore from skills-lock.json
```

Do not run `experimental_install` to overwrite local work: the vendored skills
currently differ from their lock entries, and the CLI reports them as modified.
Review those changes before restoring anything.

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
- Public routes are covered by `e2e/a11y.spec.ts`; the seeded admin suite covers `/admin/crm` and the visual-edit overlay.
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
| New UI or visual redesign | `frontend-design` |
| New or restructured documentation | `documentation-writer` |
| Security audit, auth, RLS, uploads or sanitizer | `security-review` |
| **Content editor, CRM, or anything that can send email** | **`cms-editor-and-crm`** |
| **ICE crawler, DOJ cursor, or `ice-evidence`** | **`ice-crawl-and-evidence`** |
| **CI workflow, runner, or e2e build tuning** | **`self-hosted-runner-ci`** |
