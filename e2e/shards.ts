/**
 * Deterministic, measured four-way partition of the Playwright suite.
 *
 * ## Why this file exists
 *
 * Playwright's `--shard=N/4` divides by **file, balanced by test count**. Test
 * count is not cost. Run `46467956783` (2026-11-30) measured the split it
 * produced, in reported test seconds per shard:
 *
 *   shard 1 = 1026 s (a11y, contact, account-entry, admin-*)
 *   shard 2 =   26 s (core-journeys, edge-functions, editability)
 *   shard 3 =  485 s (header-clearance/content/fit, ice-alerts)
 *   shard 4 =   78 s (mfa, navigation, search, theme)
 *
 * Two shards carried 40× the work of the other two. `a11y.spec.ts` was a single
 * test case scanning 21 routes in both themes; `contact.spec.ts` submits the
 * form seven times; `header-fit.spec.ts` walks eight viewports. Each is one
 * test, so the count sees none of it.
 *
 * That run also produced the first partition, measured on a host the suite no
 * longer runs on: 483/483/483/482 s, one expensive spec per shard. It is kept
 * in the history because it is why this file exists, not because it is the
 * current cost — see the next section.
 *
 * ## The weights are measured on the host the suite runs on
 *
 * Run `46499917950` (2026-11-30) is the first green four-shard run after the
 * suite moved to `pool-backend` (`ram-4g`), and it is the basis for the table
 * below. It measured 26 spec files and 322.0 s of test time; the partition
 * inherited from the starved host divided that 29 / 111 / 53 / 129 s — 4.4×
 * between the lightest and the heaviest shard, because the old weights carried
 * costs that no longer exist: the `load`-event waits were removed and the a11y
 * sweep became two tests, one per theme.
 *
 * Re-derived from this run, the partition is 90.4 / 78.8 / 76.4 / 76.4 s.
 * `a11y` and `ice-alerts` are each about a quarter of the suite's test time,
 * so each owns a shard; the remaining 24 specs fill the other two.
 *
 * The table is data, and `assertCostModel()` enforces it at config load: every
 * assigned spec must have a measured weight, a shard may own at most one spec
 * of 60 s or more, and the heaviest shard may not exceed 1.25× the mean. A new
 * spec cannot be added without measuring it, and a heavy spec cannot be
 * dropped into a full shard. That is the difference between a measured
 * partition and a comment claiming one.
 *
 * ## The seeded-session specs are weighted at their skip cost
 *
 * `admin-authenticated.spec.ts`, `mfa-challenge.spec.ts` and
 * `visual-editor-shell.spec.ts` carry credential-gated tests, and this
 * repository has no `E2E_ADMIN_*` / `E2E_MFA_*` secrets — so those tests never
 * run here and their weights are the cost of a skip, not of the surface. If the
 * secrets are ever added, re-measure: a large change will break the balance
 * check, a small one will not, so a config that loads is not proof the weights
 * are current.
 *
 * ## Rebalancing
 *
 *   1. Run the suite on the `ram-4g` runner (`E2E_SHARD=…` or the whole suite).
 *   2. Download the run's `playwright-timings-*` artifacts and sum
 *      `results[].duration` per spec file, keeping retries — a spec that needs
 *      a retry costs that too. The workflow sets `PLAYWRIGHT_JSON_OUTPUT_NAME`
 *      for every shard, so the report exists even for a failed run.
 *   3. Update `SPEC_SECONDS`, then assign heaviest-first into the lightest
 *      shard, at most one spec of 60 s or more per shard.
 *
 * The config refuses to start when the table and the groups disagree.
 *
 * ## Why the weights are runner seconds, not local seconds
 *
 * Locally a11y takes 30 s and the whole suite about two minutes. The gate is
 * sized for the runner, where a fresh browser context plus its first render
 * against a loaded `next start` cost 16–52 s against 0.17–0.21 s locally
 * (`docs/ci-runners.md`). Local seconds would put a11y and the header specs on
 * the same shard, which is the imbalance this file removes.
 */

/** Number of `build-e2e-test` jobs. The job name and this value must agree. */
export const SHARD_COUNT = 4;

/** A spec this expensive gets a shard of its own, with only cheap neighbours. */
export const HEAVY_SPEC_SECONDS = 60;

/** How far the heaviest shard may sit above the mean before the config refuses. */
export const MAX_SHARD_IMBALANCE = 1.25;

/**
 * Measured runner seconds per spec file, retries included.
 *
 * Run `46499917950` (2026-11-30, `pool-backend`), summed from the `list`
 * reporter: 26 spec files and 322.0 s of test time from the 123 tests that ran
 * (16 more skipped, and a skip contributes no time). The setup project and
 * per-file worker startup add 3–4 s per shard; they are roughly constant and
 * deliberately not part of the weights.
 */
export const SPEC_SECONDS: Readonly<Record<string, number>> = {
  'a11y.spec.ts': 90.4,
  'ice-alerts.spec.ts': 78.8,
  'structure.spec.ts': 32.9,
  'editability.spec.ts': 23.0,
  'theme-a11y.spec.ts': 21.3,
  'contact.spec.ts': 12.0,
  'header-fit.spec.ts': 8.5,
  'theme-toggle.spec.ts': 7.2,
  'core-journeys.spec.ts': 6.9,
  'header-clearance.spec.ts': 4.9,
  'account-entry.spec.ts': 4.0,
  'search.spec.ts': 4.0,
  'mobile-navigation.spec.ts': 3.5,
  'instant.spec.ts': 3.4,
  'admin-content.spec.ts': 3.2,
  'admin-crm.spec.ts': 3.2,
  'link-integrity.spec.ts': 2.8,
  'wall-e.spec.ts': 2.3,
  'edge-functions.spec.ts': 1.7,
  'header-content.spec.ts': 1.5,
  'newsletter-filter.spec.ts': 1.4,
  'api-health.spec.ts': 1.3,
  'admin-authenticated.spec.ts': 1.1,
  'primary-nav-order.spec.ts': 1.1,
  'visual-editor-shell.spec.ts': 1.0,
  'mfa-challenge.spec.ts': 0.6,
};

/**
 * The spec files each shard runs. The comment on each group is its total from
 * `SPEC_SECONDS`.
 *
 * The partition is data, not logic, so a new spec file must be added here. The
 * config checks coverage on load and throws instead of silently dropping it.
 */
export const SHARD_SPECS: Record<number, readonly string[]> = {
  // 90.4 s — a11y alone: two tests, 28% of the suite's test time.
  1: ['a11y.spec.ts'],
  // 78.8 s — ice-alerts alone: 22 map tests, the second-heaviest file.
  2: ['ice-alerts.spec.ts'],
  // 76.4 s — the heaviest remaining spec plus eleven cheap ones.
  3: [
    'structure.spec.ts',
    'contact.spec.ts',
    'theme-toggle.spec.ts',
    'core-journeys.spec.ts',
    'search.spec.ts',
    'instant.spec.ts',
    'admin-crm.spec.ts',
    'wall-e.spec.ts',
    'header-content.spec.ts',
    'api-health.spec.ts',
    'primary-nav-order.spec.ts',
    'mfa-challenge.spec.ts',
  ],
  // 76.4 s — editability, theme-a11y and the header/link specs.
  4: [
    'editability.spec.ts',
    'theme-a11y.spec.ts',
    'header-fit.spec.ts',
    'header-clearance.spec.ts',
    'account-entry.spec.ts',
    'mobile-navigation.spec.ts',
    'admin-content.spec.ts',
    'link-integrity.spec.ts',
    'edge-functions.spec.ts',
    'newsletter-filter.spec.ts',
    'admin-authenticated.spec.ts',
    'visual-editor-shell.spec.ts',
  ],
};

/**
 * Each shard's measured test seconds, from `SPEC_SECONDS`.
 *
 * Throws on an unweighted spec rather than counting it as zero: a total that
 * silently omits a spec is worse than no total, and `assertCostModel()` is the
 * guard that makes the table complete.
 */
export function shardTotals(): Record<number, number> {
  const totals: Record<number, number> = {};
  for (const [shard, files] of Object.entries(SHARD_SPECS)) {
    totals[Number(shard)] = files.reduce((sum, file) => {
      const seconds = SPEC_SECONDS[file];
      if (seconds === undefined) {
        throw new Error(`No measured weight for ${file}; run assertCostModel() first.`);
      }
      return sum + seconds;
    }, 0);
  }
  return totals;
}

/**
 * A shard's spec files as Playwright `testMatch` globs.
 *
 * Throws on an unknown shard rather than running the whole suite in a job that
 * claims to be one slice of it — a silent full run inside a 20-minute job is
 * the failure this partition exists to prevent.
 */
export function specFilesForShard(shard: number): string[] {
  const files = SHARD_SPECS[shard];
  if (!files) {
    throw new Error(`E2E_SHARD must be an integer 1..${SHARD_COUNT}; received ${String(shard)}.`);
  }
  return files.map((file) => `**/${file}`);
}

/**
 * Every spec on disk appears in exactly one shard.
 *
 * Called by `playwright.config.ts` on load. A new spec file that is not added
 * to `SHARD_SPECS` would otherwise run in no shard at all, and the job would
 * still be green — the one failure mode a hand-maintained partition must not
 * have.
 */
export function assertPartitionCovers(specFilesOnDisk: readonly string[]): void {
  const assigned = Object.values(SHARD_SPECS).flat();
  const duplicates = assigned.filter((file, index) => assigned.indexOf(file) !== index);
  if (duplicates.length > 0) {
    throw new Error(
      `E2E shard partition assigns these specs more than once: ${duplicates.join(', ')}`
    );
  }
  const missing = specFilesOnDisk.filter((file) => !assigned.includes(file));
  const unknown = assigned.filter((file) => !specFilesOnDisk.includes(file));
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      'E2E shard partition is out of date with e2e/*.spec.ts. ' +
        `Unassigned: ${missing.join(', ') || 'none'}. Missing from disk: ${unknown.join(', ') || 'none'}. ` +
        'Re-derive e2e/shards.ts from a measured run (see its header).'
    );
  }
}

/**
 * The partition is balanced against the measured cost of every spec it owns.
 *
 * Membership alone is not enough: a partition can cover every file and still
 * hand one shard 4× the work, which is exactly the defect Playwright's
 * count-based `--shard` produced. These checks are arithmetic over static
 * data, so they cannot flake — they either describe the table in this file or
 * they do not.
 *
 * This is the cost half only; duplicate and orphan detection lives in
 * `assertPartitionCovers()`, which needs the disk listing. Call that one first,
 * then this one — the config does.
 */
export function assertCostModel(): void {
  // A group numbered outside the matrix would pass coverage and never be
  // scheduled, which is the same silent-loss failure the partition guards.
  // Compare the raw keys: `Number('01')` is 1, but `SHARD_SPECS[1]` is not the
  // '01' entry, so a numeric comparison would accept a group no lookup reaches.
  const keys = Object.keys(SHARD_SPECS).sort((a, b) => Number(a) - Number(b));
  const expected = Array.from({ length: SHARD_COUNT }, (_, index) => String(index + 1));
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    throw new Error(
      `E2E shard groups must be numbered exactly 1..${SHARD_COUNT}; got ${keys.join(', ')}. ` +
        'The matrix schedules those numbers and nothing else.'
    );
  }

  const assigned = Object.values(SHARD_SPECS).flat();
  const unweighted = assigned.filter((file) => !(file in SPEC_SECONDS));
  const orphaned = Object.keys(SPEC_SECONDS).filter((file) => !assigned.includes(file));
  if (unweighted.length > 0 || orphaned.length > 0) {
    throw new Error(
      'E2E shard cost model is out of date with the partition. ' +
        `Unweighted: ${unweighted.join(', ') || 'none'}. Weighted but unassigned: ${orphaned.join(', ') || 'none'}. ` +
        'Add the measured seconds for the new spec (run 46499917950 is the template) and rebalance.'
    );
  }

  const invalid = assigned.filter((file) => {
    const seconds = SPEC_SECONDS[file];
    return !Number.isFinite(seconds) || seconds < 0;
  });
  if (invalid.length > 0) {
    throw new Error(
      `E2E shard weights must be finite and non-negative; invalid: ${invalid.join(', ')}. ` +
        'A NaN weight would make every comparison false and pass the balance check.'
    );
  }

  for (const [shard, files] of Object.entries(SHARD_SPECS)) {
    const heavy = files.filter((file) => SPEC_SECONDS[file] >= HEAVY_SPEC_SECONDS);
    if (heavy.length > 1) {
      throw new Error(
        `E2E shard ${shard} owns ${heavy.length} specs of ${HEAVY_SPEC_SECONDS}s or more ` +
          `(${heavy.join(', ')}); give each expensive spec its own shard.`
      );
    }
  }

  const totals = shardTotals();
  const values = Object.values(totals);
  const mean = values.reduce((sum, total) => sum + total, 0) / values.length;
  const heaviest = Math.max(...values);
  if (heaviest > mean * MAX_SHARD_IMBALANCE) {
    const table = Object.entries(totals)
      .map(([shard, total]) => `  shard ${shard}: ${total.toFixed(1)}s`)
      .join('\n');
    throw new Error(
      `E2E shard partition is imbalanced: the heaviest is ${heaviest.toFixed(1)}s, ` +
        `${(heaviest / mean).toFixed(2)}× the ${mean.toFixed(1)}s mean ` +
        `(limit ${MAX_SHARD_IMBALANCE}×).\n${table}\n` +
        'Re-derive the groups from SPEC_SECONDS (see the header) before merging.'
    );
  }
}
