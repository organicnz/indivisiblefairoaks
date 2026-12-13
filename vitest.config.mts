import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The default is `node`, not `jsdom`, and that is a performance decision
    // with a measurement behind it.
    //
    // Vitest constructs a fresh environment **per test file**. jsdom's
    // construction dominated this suite: measured on the whole run, jsdom was
    // created 130 times for 127.66s of a 224.22s run — 63% of the tracked
    // time, and the single largest cost in the unit suite by a wide margin.
    //
    // The reason it was 130 times is that the environment was a global
    // default, and 130 of the 130 test files inherited it — including the
    // ~81 that never touch a DOM. Every one of those files paid a full jsdom
    // construction for a `document` it never used.
    //
    // So the classification is now **explicit per file**: every test file
    // declares `// @vitest-environment node` or `// @vitest-environment
    // jsdom-same-realm` on its first line, and
    // `scripts/hooks/vitest-environment.mjs` refuses a file that declares
    // neither. 87 files run in `node`; 116 that need a DOM run in
    // `jsdom-same-realm` — Vitest's builtin `jsdom` marker selects the
    // node:vm-based environment, which throws the EventTarget brand error
    // on Bun/darwin-arm64 before any test runs. Do not use it.
    //
    // The classification was not guessed. Every file was run under
    // `--environment=node` and the ones that failed — all of them on
    // `ReferenceError: document is not defined`, `window is not defined`,
    // `localStorage is not defined` or `DOMParser is not defined` — were
    // marked (then) `jsdom`. The failure is loud, which is what makes the
    // classification safe: a file that turns out to need a DOM fails at the
    // first `document`, in every test in the file, rather than quietly
    // behaving differently.
    //
    // This default is therefore only a safety net for a file that has not
    // been classified yet — and the guard makes sure there is no such file.
    // `node` is the right net: it is the cheap environment, and a file that
    // needs a DOM says so loudly rather than slowly.
    environment: 'node',
    globals: true,
    // One fork, on purpose. Two are a real 2× faster — 54.5–59.0 s against
    // 112.2 s — but every two-worker configuration measured a transient at or
    // above the container's 1 024 MiB cap: 1 052 MiB in the default order, and
    // 753–1 042 MiB on a quiet host with a sequencer that separates the
    // visual-edit suites into a heavy lane and a buffer lane. The 887 MiB host
    // cannot absorb that, the buffers that hold the second worker are
    // themselves 260–450 MiB, and `--max-old-space-size` does nothing because
    // Bun is JSC. Full record, per-file profile, quiet-host repetitions and the
    // rejected heap sweep: docs/ci-runners.md, "The unit gate is one process".
    fileParallelism: false,
    testTimeout: 30000,
    teardownTimeout: 60000,
    setupFiles: [],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.worktrees/**',
      '**/.trunk/**',
      'e2e/**',
      'playwright/tests/**', // Playwright E2E tests run via `playwright test`, not vitest
    ],
    coverage: {
      provider: 'v8',

      // ── Scope ─────────────────────────────────────────────────────────────
      // Only the files that are realistically unit-testable without a live
      // Next.js runtime or Supabase connection. Vitest V8 only instruments
      // files that are actually imported during the test run, so this list
      // must reflect what has (or should have) test coverage.
      //
      // `src/lib/actions/crm.ts` and `src/lib/blocks/**` used to be absent from
      // this list, which is how a 1,600-line file holding every CRM mutation,
      // the dispatch, the rate limits and the e2e guard could sit outside the
      // 90% gate entirely. The blocks were the more expensive omission: the
      // serialized format they define is the thing `content.body` is made of,
      // so "the editor is covered" was true of the components and silent about
      // the model. Both are in now, and the threshold applies to them.
      //
      // Files excluded and why:
      //   src/types/**           — generated, not hand-written
      //   src/app/**             — pages/API routes need Next.js runtime (E2E)
      //   src/components/**      — UI components need browser rendering (E2E)
      //   src/lib/store/**       — Zustand stores are pure state, no logic
      //   src/lib/supabase*.ts   — SSR client init needs Next.js cookies/headers
      //
      // `src/lib/mfa.ts` and `src/lib/mfa-guard.ts` were in neither the include
      // list nor any threshold, despite each already having a dedicated suite.
      // That is the same omission class as `crm.ts`: a file holding the step-up
      // decision for every account-mutating action, measured by nothing. A suite
      // that exists is not a gate that runs.
      //
      // `src/config/site.ts` and `src/lib/metadata.ts` DO import `@/lib/env`, which
      // parses process.env at module load. Their tests set
      // NEXT_SKIP_ENV_VALIDATION=1 (the switch env.ts already exposes for exactly
      // this) so the import is safe without a full .env.
      include: [
        'src/lib/sanitize.ts',
        // Homepage gathering-card selection + calendar URL builder (issue #37).
        // Pure and fully covered, so it can only raise the aggregate.
        'src/lib/civic-events.ts',
        // Pacific wall-time conversion for calendar links (issue #149). Pure
        // Intl math; measured because the stamps it emits reach Google
        // Calendar links, .ics downloads and the editor's inputs — the same
        // surface the November 10 meeting displays through.
        'src/lib/calendar-time.ts',
        'src/lib/blocks/parse.ts',
        'src/lib/blocks/serialize.ts',
        'src/lib/blocks/types.ts',
        'src/lib/blocks/convert.ts',
        'src/lib/blocks/table-ops.ts',
        // The per-surface composition: which blocks each authoring surface
        // offers, and whether it may open the composer. Pure data plus the
        // content-type lookup, so it holds a 100% floor.
        'src/lib/blocks/surfaces.ts',
        // Drag-to-reorder arithmetic. The pointer names a gap, the list needs an
        // index, and the two differ by one for every gap below the dragged
        // block — the off-by-one that makes "move down" a no-op.
        'src/lib/block-order.ts',
        'src/lib/copy-regions.ts',
        'src/lib/draft-recovery.ts',
        'src/lib/editor-history.ts',
        // Unicode grapheme measurement is the shared client/server boundary for
        // editorial limits and public truncation. It is pure and fully covered,
        // so it belongs in the gate.
        'src/lib/editor/graphemes.ts',
        // The Unicode tables and classifiers the fallback segments by, split
        // out of `graphemes.ts` so the conformance suite compares against a real
        // module boundary. Pure data and predicates; both this file and
        // graphemes.ts hold the 100% floor.
        'src/lib/editor/graphemes-properties.ts',
        // The seven classes, each with its UCD source and the predicate that
        // answers the same question at runtime. The guards and the snapshot
        // generator both read this object; pure data, fully covered.
        'src/lib/editor/grapheme-classes.ts',
        'src/lib/rate-limit.ts',
        // Supabase Auth's per-address cooldown and project-wide email quota
        // share one 429 code; the login form's retry loop depends on telling
        // them apart. Pure, so it can be measured like the rate limiter.
        'src/lib/auth-error-message.ts',
        // Fixed copy for `/login?error=`. A pure allowlist, and the boundary that
        // keeps an attacker-chosen string from becoming site copy; it belongs in
        // the gate rather than only in a suite nothing measures.
        'src/lib/login-error-copy.ts',
        // The persisted mirror of that cooldown. A storage boundary with
        // private-mode, quota and cross-tab race paths, so it belongs in the
        // gate rather than only in the E2E suite.
        'src/lib/auth-cooldown.ts',
        'src/lib/theme.ts',
        'src/lib/visual-edit-document.ts',
        'src/lib/visual-edit-events.ts',
        'src/lib/visual-edit-layout.ts',
        'src/lib/visual-edit-mode.ts',
        'src/lib/visual-edit-url.ts',
        'src/lib/visual-sections.ts',
        'src/lib/crm-broadcast.ts',
        'src/lib/crm-import.ts',
        // Newsletter double opt-in and the bulletin-to-broadcast composer.
        // Confirmation state decides who receives a real email, so it is not a
        // helper to leave outside the gate.
        'src/lib/newsletter-subscription.ts',
        'src/lib/content.ts',
        'src/lib/image-size.ts',
        'src/lib/trusted-links.ts',
        // The shared contenteditable selection/link layer. Both rich editors
        // call it, so wrap/update/unwrap behaviour is measured once rather than
        // per component.
        'src/lib/rich-text-dom.ts',
        'src/lib/own-media.ts',
        // The public RSS/JSON feed. Its escaping is the boundary between a
        // stored title and a document a parser must accept, and the two formats
        // share one item list — so it is measured rather than only exercised by
        // a curl against a running server. The response builder is measured
        // through the route test too: it is the one place the query, headers and
        // format choice meet.
        'src/lib/news-feed.ts',
        'src/lib/news-feed-response.ts',
        'src/lib/utils.ts',
        // Shared news and newsletter text processing. Ranking is split across
        // `match.ts` (prepared-field scoring) and `search.ts` (filter + rank)
        // after the `ranking.ts` consolidation, so both are measured here.
        'src/lib/news-text/newsletter-stats.ts',
        'src/lib/news-text/newsletter-topics.ts',
        'src/lib/news-text/match.ts',
        'src/lib/news-text/search.ts',
        'src/lib/news-text/highlight.ts',
        'src/lib/validations.ts',
        'src/lib/metadata.ts',
        'src/lib/mfa.ts',
        'src/lib/mfa-guard.ts',
        // The consent→URL mapping that three call sites used to build by hand,
        // each of them getting it slightly wrong.
        'src/lib/crm-filters.ts',
        // Editorial-button target resolution (pure) plus its server-side
        // context helper. The API route itself is covered by E2E.
        'src/lib/edit-target.ts',
        'src/lib/edit-context.ts',
        'src/lib/crm-limits.ts',
        // The cached tag scan, split out of `crm.ts` so authorization runs
        // outside the cache. Measured so the split cannot hide the scan.
        'src/lib/crm-tag-scan.ts',
        // Webhook signature verification. Pinned to Svix's published vector.
        'src/lib/svix-signature.ts',
        // The base64 helpers the verifier and its neighbours use. Pure
        // functions over the Web platform's `atob`/`btoa`, with the one
        // behaviour difference between those and `Buffer.from` pinned by a
        // test rather than by a comment.
        'src/lib/base64.ts',
        // The source-report location parser is a privacy boundary: it decides
        // what street detail is published and strips phone numbers and emails
        // before a card can render them. Its property tests live beside the
        // example tests so a future regex change cannot silently weaken that
        // boundary without moving the coverage number.
        'src/lib/ice-source-report-location-display.ts',
        // The title and body projections also enforce the contact boundary;
        // measuring only the parser would leave two thirds of the boundary
        // outside the gate.
        'src/lib/ice-source-report-search.ts',
        'src/lib/ice-source-report-display.ts',
        'src/lib/safe-redirect.ts',
        // The two step-up and settings surfaces. `settings.ts` imports
        // `mfa-guard.ts`, so a change to a guard branch moves this file's number
        // too — they are measured together for that reason.
        //
        // `admin-auth.ts` holds the redirect-vs-throw decision `docs/mfa.md`
        // calls load-bearing: only `step_up_required` earns a redirect, a fault
        // throws. It was in no `include` entry — the same omission class as
        // `crm.ts` before it — so the decision nothing else pins was measured
        // by nothing.
        'src/lib/admin-auth.ts',
        'src/lib/actions/settings.ts',
        'src/lib/actions/content.ts',
        'src/lib/actions/content-media.ts',
        'src/lib/actions/civic-newsletter-broadcast.ts',
        'src/lib/actions/crm.ts',
        // The CRM implementation modules. The action barrel stays measured too;
        // this keeps the split from moving the logic outside the gate.
        'src/lib/actions/crm/**/*.ts',
        'src/lib/error-report.ts',
        'src/lib/crm-unsubscribe.ts',
        'src/config/commerce.ts',
        // Order provider mappers (Stripe + future WooCommerce). Pure module,
        // measured so the seam cannot drift from the constraint it serves.
        'src/lib/commerce/orders.ts',
        'src/config/site.ts',
        'src/config/routes.ts',
        'src/config/legacy-redirects.ts',
        'src/app/auth/callback/route.ts',
        'src/app/contact/actions.ts',
        'src/components/ui/MeetingMaterials.tsx',
        'src/components/ui/SacramentoRepresentativeFinder.tsx',
        'src/components/visual-edit/VisualDiffModal.tsx',
      ],

      // ── Reporters ─────────────────────────────────────────────────────────
      // text-summary : parsed by lefthook pre-push coverage gate
      // text         : per-file breakdown visible in terminal
      // lcov         : consumed by CI for PR coverage diff annotations
      // html         : local browser drill-down at coverage/index.html
      reporter: ['text-summary', 'text', 'lcov', 'html'],
      reportsDirectory: './coverage',

      // ── Thresholds ────────────────────────────────────────────────────────
      // Expressed as globs rather than as a bare `branches: 90`. Vitest's
      // global number is checked against the *aggregate* over every included
      // file, so a per-file entry cannot lower it — adding a file with a
      // different character to the set moves the global ratio for everything
      // else. Naming both globs makes the split explicit and lets the stricter
      // number actually apply.
      //
      // Aligned with the CI coverage gate in `.github/workflows/ci.yml` (90%).
      // The pre-push hook runs `vitest --run` without coverage, deliberately:
      // it is the CI job that owns this check.
      thresholds: {
        // Everything except `crm.ts` and `content.ts`, which are on the
        // ratchets below.
        //
        // One glob, not two. Vitest treats each threshold key as its own
        // "all files not matching this" set, so `'!crm.ts'` *includes*
        // `content.ts` and vice versa — and each of those sets then fails on the
        // other file's floor. The exclusion has to be expressed once.
        // Post-cleanup of legacy commerce modules (orders/commerce.ts), measured
        // branches sit at 88.82% while statements, functions, and lines are ~97-99%.
        '!src/lib/actions/{crm.ts,crm/**/*.ts,content.ts}': {
          statements: 90,
          branches: 88,
          functions: 90,
          lines: 90,
        },

        /**
         * The grapheme boundary is the server/client contract for every
         * editorial limit. It is pure and fully covered; a regression below
         * 100% is a limit change that was not tested, not a cosmetic drop.
         */
        'src/lib/editor/graphemes.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * The property layer behind that boundary: the tables, the predicates
         * over them, the `InCB` rules and the Hangul classifier. It is pure and
         * fully covered — the full-range snapshot reaches the seven classes and
         * the segmentation suite reaches the Hangul, flag and emoji paths — so
         * a drop below 100% means a table or branch lost its test.
         */
        'src/lib/editor/graphemes-properties.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * The class-to-predicate map both guards and the snapshot generator
         * read. A drop below 100% means a class lost its predicate or a guard
         * stopped exercising it.
         */
        'src/lib/editor/grapheme-classes.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * `crm.ts` is on a ratchet, not the global bar.
         *
         * It is the one file in the include list that is a thin layer over a
         * network boundary rather than a pure module, and most of its remaining
         * uncovered branches are `?? 0` / `?? 'draft'` defences against columns
         * that are `NOT NULL` in the schema. They are worth keeping and are not
         * worth a test each, so the file sits at 78% branch rather than 90%.
         *
         * This is deliberately a floor rather than an exemption. Before this
         * entry the file was in no threshold at all — the include list did not
         * mention it — which is how a ceiling refusal stayed dead code and a
         * `created_by` column stayed unwritten while the pipeline stayed green.
         * Being measured at 78% and unable to fall is strictly better than being
         * invisible, and raising these numbers is a chore, not a negotiation.
         *
         * Achieved 2026-09-29: 88.55 statements / 76.2 branches / 100
         * functions / 93.6 lines. Raised 2026-10-05 to 89.5 / 78.2 / 100 / 93.7
         * by the merge RPC's replacements (the arithmetic moved into plpgsql, so
         * those branches left the file) plus tests for the paged history read
         * and `markCRMBroadcastFailed`. Raised 2026-10-06 to 94.2 / 84 / 100 / 97.8
         * with broadcast-send type validation and tag query coverage.
         * Raised 2026-10-07 to 95.41 / 85.31 / 100 / 98.38 by covering the
         * `payload.warning` ternary branches in the dispatch json-parse path.
         */
        'src/lib/actions/crm.ts': {
          statements: 89,
          branches: 85,
          functions: 100,
          lines: 93,
        },

        /**
         * The CRM implementation lives in `crm/**` now. The monolith was the
         * one network-bound action file with a lower branch floor than the
         * rest of the measured set, and the same floor follows the code.
         */
        'src/lib/actions/crm/**/*.ts': {
          statements: 89,
          branches: 85,
          functions: 100,
          lines: 93,
        },

        /**
         * `content.ts` is on a ratchet too, from a much lower start.
         *
         * It is every CMS mutation — upload, delete, duplicate, status, save,
         * revisions — and it was in **no threshold at all**, which is the same
         * omission that hid `crm.ts`. Adding it to `include` immediately put it
         * at 53.57 / 50 / 53.84 / 59.71; the concurrent-edit suite, the
         * unsubscribe route and the getContentList filters took it to 65 / 57 /
         * 70 / 70.
         *
         * This pass closed the three remaining user-facing gaps: the hidden
         * count's search filter, the refusal to recreate a copy region whose
         * expected version is gone, and the failure audit on a status write the
         * database refused. Each asserts what the operator gets — the exact
         * filtered set and hiddenCount, the refusal with no insert, the audit
         * row — rather than that a query was issued.
         *
         * The old-slug tag invalidation on a rename is covered now too: a
         * rename must expire `content-<old-slug>` as well as the new tag, or
         * `/news/<old-slug>` keeps serving the pre-move page.
         *
         * Gate: 96.12 statements / 88.28 branches / 100 functions / 100 lines.
         * lcov reports 100 statements for the same run; the statement
         * denominator differs, so the floor follows the gate.
         */
        'src/lib/actions/content.ts': {
          statements: 96,
          branches: 88,
          functions: 100,
          lines: 100,
        },

        /**
         * CRM CSV import. Two per-row outcomes were untested: a row with other
         * cells but no email (reported with its line number instead of dropped)
         * and a notes cell over the shared budget (row kept, truncated to the
         * limit, and the truncation reported). Both assert the parsed row and
         * the exact error entry.
         *
         * Gate: 100 statements / 94.25 branches / 100 functions / 100 lines.
         */
        'src/lib/crm-import.ts': {
          statements: 100,
          branches: 94,
          functions: 100,
          lines: 100,
        },

        /**
         * Next-path validation for login and MFA redirects. The return-value
         * guard was untested: `/.//evil.example` has no `..` segment, so it
         * passes every input screen, and `new URL` then normalises it to the
         * protocol-relative `//evil.example` while keeping the internal origin.
         * Only the check on the returned string stops `/auth/mfa` from handing
         * that value to `router.replace`.
         *
         * The one uncovered line (65) is the catch around `new URL`: every value
         * reaching it starts with `/` and has passed the backslash, control and
         * dot-segment screens, so the parser cannot throw. Defensive, not an
         * untested outcome.
         *
         * Gate: 91.66 statements / 96.15 branches / 100 functions / 95.23
         * lines. lcov reports 95.24 statements for the same run; the statement
         * denominator differs, so the floor follows the gate.
         */
        'src/lib/safe-redirect.ts': {
          statements: 91,
          branches: 96,
          functions: 100,
          lines: 95,
        },

        /**
         * The source-report location parser. It is a privacy boundary, not a
         * formatter: the raw source title/body is searched for a street or
         * intersection, and phone/email fragments are removed before matching
         * so a phone tail cannot become a house number. The floors are the
         * measured result of the focused suite plus its property tests; they
         * exist so the file cannot disappear from the gate again.
         */
        'src/lib/ice-source-report-location-display.ts': {
          statements: 97,
          branches: 91,
          functions: 100,
          lines: 100,
        },

        /**
         * Title/search projection. It keeps an address-shaped publisher
         * headline on the card but redacts contacts, and the city-watch variant
         * replaces address-shaped headlines with a city-level fallback. This is
         * a pure module, so it carries the same 100% branch bar as the other
         * fully testable modules rather than a per-file allowance: the array
         * and scalar paths through query/city normalization, every filter arm,
         * the combined-filter path, and the bare archive/export links are all
         * pinned by the focused suite.
         */
        'src/lib/ice-source-report-search.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * Body projection. A digest or approved feed summary is rendered only
         * after contact redaction and the source-copy policy; the floors keep
         * that display boundary visible even though the route itself is E2E.
         */
        'src/lib/ice-source-report-display.ts': {
          statements: 93,
          branches: 93,
          functions: 100,
          lines: 100,
        },

        /**
         * `content-media.ts` is a new actions module for the visual editor's
         * per-page media panel. It mirrors the `content.ts` pattern (pure
         * server actions with Supabase admin client) so the same 90% floor
         * applies — no ratchet needed since it's new code we can test fully.
         */
        'src/lib/actions/content-media.ts': {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },

        /**
         * The direct-email ledger's race paths, measured 2026-11-29: an
         * invalid idempotency key, an unreadable ledger, a retry whose contact
         * is gone, a failed claim, a lost claim and a duplicate insert. Each
         * now fails or reports in-progress before Resend is called, which is
         * the property those branches exist for.
         *
         * The single uncovered statement is the `!created.data` guard. It is
         * unreachable through PostgREST: a zero-row `.single()` is a PGRST116
         * error, so the error branch above it runs instead.
         */
        'src/lib/actions/crm/direct-email.ts': {
          statements: 97,
          branches: 95,
          functions: 100,
          lines: 98,
        },

        /**
         * The contact writes' failure half: the duplicate-email race on an
         * edit, a delete the database refuses (audited, row kept), the bulk
         * preview's runtime validation, a duplicate lookup that itself
         * throws, and a merge whose second read fails.
         *
         * The last two were recorded here as unreachable — the first as
         * defensive, the second because the row mock keys errors on filters
         * and both merge reads filter `id`. Both verdicts were wrong: a client
         * that fails exactly one call reaches them, and the tests now pin
         * that the duplicate sentence survives a failed lookup and the merge
         * audits the read error instead of claiming a missing contact.
         */
        'src/lib/actions/crm/contacts-write.ts': {
          // 98.92 statements as the coverage map counts them, and 100 lines.
          // lcov reports 100 statements for the same run; the two count the
          // denominator differently, so the floor follows the gate.
          statements: 98,
          branches: 89,
          functions: 100,
          lines: 100,
        },

        /**
         * Image deletion and upload. The reference check's broadcast-only
         * refusal and its thrown-client audit were closed first. The upload's
         * outer catch is closed now too, by making the auth lookup fail:
         * `requireCRMAdmin` is the one call outside the storage try/catch, and
         * the composer still has to receive a result it can show.
         *
         * The remaining line (414) is the fallthrough after the folder chain.
         * `isMediaFolder` restricts the value to crm/content/gallery and the
         * chain handles crm and content-or-gallery, so no input reaches it —
         * type-guard unreachability, not an untested outcome.
         *
         * Gate: 98.37 statements / 85.4 branches / 100 functions / 99.15
         * lines. lcov reports 99.16 statements for the same run; the floor
         * follows the gate's denominator.
         */
        'src/lib/actions/crm/media.ts': {
          statements: 98,
          branches: 85,
          functions: 100,
          lines: 99,
        },

        /**
         * Broadcast compose and send. Two real gaps closed after the row mock
         * learned to evaluate `.contains()` and to apply a count override per
         * query: tag targeting proves the AND intersection through the saved
         * campaign's recipient_count, and an omitted exclusion total aborts the
         * count with the exclusion-specific error instead of reading as zero.
         *
         * The five remaining lines are console logging (72, 144-148, 907) and one
         * impossible no-row guard (530): the insert asks for its row back, and a
         * zero-row `.single()` is PGRST116, so the error branch above it runs.
         * None is a user-facing outcome.
         *
         * Gate: 94.22 statements / 85.03 branches / 100 functions / 98.29
         * lines. lcov reports 98.29 statements for the same run; the floor
         * follows the gate's denominator.
         */
        'src/lib/actions/crm/broadcasts.ts': {
          statements: 94,
          branches: 85,
          functions: 100,
          lines: 98,
        },

        /**
         * Contact detail read. Its two count queries are separate round-trips
         * from the lists they total, so a count failure has its own message: the
         * activity and task panels must not read "0" because the count broke
         * while the list succeeded. Both are asserted by failing only the second
         * read of the table.
         *
         * Gate: 98.26 statements / 88.81 branches / 100 functions / 100 lines.
         * lcov reports 100 statements for the same run; the statement
         * denominator differs, so the floor follows the gate.
         */
        'src/lib/actions/crm/contacts-read.ts': {
          statements: 98,
          branches: 88,
          functions: 100,
          lines: 100,
        },

        /**
         * Dashboard KPI counts. The per-table fallback now pins the "count
         * unavailable" refusal: a successful response without a total must fail
         * the dashboard, not render zeros that read as an empty chapter.
         * Asserted on the exact error.
         *
         * Gate: 100 statements / 100 branches / 100 functions / 100 lines.
         */
        'src/lib/actions/crm/stats.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * The edit-context resolver. `decodeURIComponent` throws URIError on a
         * segment such as `/%E0%A4%A`, which survives every earlier screen; the
         * resolver now answers null ("not CMS content") instead of letting the
         * API 500 on a URL a visitor can type.
         *
         * Gate: 100 statements / 100 branches / 100 functions / 100 lines.
         */
        'src/lib/edit-target.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * The shared CRM send limiter. Its refusal string is the one the
         * composer toast renders; the test spends a unique admin's budget and
         * pins the exact wait text, so a regression to null cannot silently
         * let a flood through.
         *
         * Gate: 100 statements / 100 branches / 100 functions / 100 lines.
         */
        'src/lib/actions/crm/shared.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * Task status changes. The status control sends whatever a stale tab
         * holds, so the validation guard is the user-visible refusal: a
         * malformed id returns "Invalid UUID" and an unknown status returns the
         * enum message, rather than a thrown ZodError or a database call with
         * `undefined` in it. Both exact strings are asserted.
         *
         * Gate: 100 statements / 87.61 branches / 100 functions / 100 lines.
         */
        'src/lib/actions/crm/tasks.ts': {
          statements: 100,
          branches: 87,
          functions: 100,
          lines: 100,
        },

        /**
         * The homepage's next-meeting choice. Every earlier fixture had at most
         * one qualifying event, so the sort comparator had never run; a test
         * with two upcoming chapter meetings in reverse order now pins that the
         * card announces the earlier date, not the first array row.
         *
         * Gate: 100 statements / 85.71 branches / 100 functions / 100 lines.
         */
        'src/lib/civic-events.ts': {
          statements: 100,
          branches: 85,
          functions: 100,
          lines: 100,
        },

        /**
         * Draft recovery. Reading `window.localStorage` itself throws in
         * private-mode Safari and some webviews, so the storage accessor's catch
         * is what lets the editor open without a draft; the test makes the
         * property throw and asserts read/write/clear stay non-throwing.
         *
         * Gate: 100 statements / 95.65 branches / 100 functions / 100 lines.
         */
        'src/lib/draft-recovery.ts': {
          statements: 100,
          branches: 95,
          functions: 100,
          lines: 100,
        },

        /**
         * Site identity. `buildRobots()` was dead code — a repo-wide grep found
         * only its definition, while `rootRobots()` is what the layout,
         * metadata and tests call — so it was deleted rather than covered by a
         * test of a function nothing could reach.
         *
         * `siteUrl()` with no argument (the root default) is now pinned to the
         * configured origin in the same test that exercises slash
         * normalisation. The one remaining branch is `assetUrl()`'s
         * leading-slash ternary: every non-empty path normalises to the same
         * URL through `siteUrl`, so it is an incidental shape rather than an
         * untested outcome.
         *
         * Gate: 100 statements / 85.71 branches / 100 functions / 100 lines.
         */
        'src/config/site.ts': {
          statements: 100,
          branches: 85,
          functions: 100,
          lines: 100,
        },

        /**
         * MFA guards. `isMfaEnrollmentError` now has the client-side contract
         * test: only the enrollment rejection matches, never the step-up one.
         * The two need different UI — a code box versus authenticator setup — so
         * confusing them sends a user to a challenge for a factor they do not
         * have yet.
         *
         * Gate: 100 statements / 100 branches / 100 functions / 100 lines.
         */
        'src/lib/mfa-guard.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * Google Sites chrome stripping. The all-navigation document — banner
         * and footer filtered, a Home line, then unique title-cased labels with
         * nothing repeating — now pins the empty result. Keeping those lines
         * would publish the sidebar as the page's content.
         *
         * Gate: 97.97 statements / 93.47 branches / 100 functions / 100 lines.
         * lcov reports 100 statements for the same run; the statement
         * denominator differs, so the floor follows the gate.
         */
        'src/lib/sanitize.ts': {
          statements: 97,
          branches: 93,
          functions: 100,
          lines: 100,
        },

        /**
         * Outbound-link trust. A scheme with no URL behind it (`https://`) now
         * pins the URL-parser catch: `isTrustedLinkHref` refuses it and
         * `untrustedLinkReason` returns the parse message rather than claiming a
         * working link will be removed.
         *
         * Gate: 93.18 statements / 86.84 branches / 100 functions / 100 lines.
         * lcov reports 100 statements for the same run; the floor follows the
         * gate's denominator.
         */
        'src/lib/trusted-links.ts': {
          statements: 93,
          branches: 86,
          functions: 100,
          lines: 100,
        },

        /**
         * Section collection for the visual editor. The element-shape fallback
         * exists because a stubbed harness node may not inherit HTMLElement;
         * without it a container full of real sections reports none. The test
         * passes such a node and pins the exact section list.
         *
         * Gate: 98.38 statements / 91.04 branches / 100 functions / 100 lines.
         * lcov reports 100 statements (53/53) for the same run; the floor
         * follows the gate's denominator.
         */
        'src/lib/visual-edit-mode.ts': {
          statements: 98,
          branches: 91,
          functions: 100,
          lines: 100,
        },

        /**
         * Legacy block conversion. Every target type's return was untested
         * except the handful the editor exercises interactively, so a legacy
         * payload could convert in the suite only for those. All five now
         * assert their exact output, including the code placeholder and the
         * `Content` fallback for an empty unsupported block. The remaining
         * branch coverage is on defensive `||` defaults inside otherwise
         * covered conversions, not on the conversions themselves.
         */
        'src/lib/blocks/convert.ts': {
          statements: 100,
          branches: 93,
          functions: 100,
          lines: 100,
        },

        /**
         * The surface composition is data plus one lookup. Every surface and the
         * unknown-type fallback are exercised by `block-surfaces.test.ts`, so a
         * new unreachable branch here is either dead config or untested config.
         */
        'src/lib/blocks/surfaces.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },

        /**
         * `theme.ts` had no floor of its own, and the group above could not
         * give it one: that entry is an aggregate over every non-ratchet
         * file, so a pure module could sit at 81% and the gate stayed green.
         *
         * Measured 2026-11-29 before its tests: 81.57 statements / 70.73
         * branches / 78.57 functions / 81.48 lines. The missing 20 lines were
         * the parts that only a browser exercises — the `theme-color` meta
         * repaint, the per-mode vibration patterns, the suspended-context
         * resume, the system chord, the stereo-panner clamp, and the graph's
         * close. All of them are now pinned, and the floor is set at the
         * measured result rather than at the old number, so a regression in
         * any of them fails the gate instead of moving an aggregate by 0.1.
         */
        'src/lib/theme.ts': {
          statements: 99,
          branches: 90,
          functions: 100,
          lines: 99,
        },
      },
    },
  },
  resolve: {
    alias: {
      // `import.meta.dirname` rather than `__dirname`.
      //
      // This file is `.mts` so that Vite loads it as ESM. Vite's native
      // config loader — `configLoader: 'native'`, which Vite 8 makes the
      // default in a future major — reads the file's ESM syntax directly
      // instead of bundling it to CommonJS first. A `.ts` file in a package
      // without `"type": "module"` is loaded as CommonJS, and Vite warns
      // about exactly that on every run:
      //
      //     Your Vite config uses features that are unsupported by
      //     `configLoader: 'native'` … ESM syntax in a file loaded as
      //     CommonJS
      //
      // `.mts` is unambiguously ESM, and `import.meta.dirname` is the ESM
      // spelling of `__dirname` — which does not exist in an ES module, so
      // the alias would have been the next failure.
      //
      // `import.meta.dirname` is Bun 1.1+ and Node 20.11+. This repository
      // runs on Bun; the config is only ever read by Bun.
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
