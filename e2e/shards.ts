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
 * Two shards carried 40× the work of the other two. `a11y.spec.ts` is a single
 * test case that scans 21 routes in both themes; `contact.spec.ts` submits the
 * form seven times; `header-fit.spec.ts` walks eight viewports. Each is one
 * test, so the count sees none of it.
 *
 * The table below is that measurement turned into a partition: heaviest spec
 * first, into the lightest shard, with the constraint that a shard takes at
 * most one spec costing 150 s or more. The result is 483/483/483/482 measured
 * seconds, and each shard owns exactly one of the expensive specs.
 *
 * ## Rebalancing
 *
 * Do not hand-edit the groups. Re-derive them from a fresh run:
 *
 *   1. Run the suite with `--reporter=json` (`PLAYWRIGHT_JSON_OUTPUT_NAME=...`).
 *   2. Sum `results[].duration` per spec file, keeping retries — a spec that
 *      needs a retry costs that too.
 *   3. Assign heaviest-first to the lightest shard, one spec of >= 150 s each.
 *
 * The partition is data, not logic, so a new spec file must be added here. The
 * config checks coverage on load and throws instead of silently dropping it.
 *
 * ## Why the weights are runner seconds, not local seconds
 *
 * Locally a11y takes 30 s and the whole suite about two minutes. The gate is
 * sized for the runner, where a fresh browser context plus its first render
 * against a loaded `next start` costs 16–52 s against 0.17–0.21 s locally
 * (`docs/ci-runners.md`). Local seconds would put a11y and the header specs on
 * the same shard, which is the imbalance this file removes.
 */

/** Number of `build-e2e-test` jobs. The job name and this value must agree. */
export const SHARD_COUNT = 4;

/**
 * Measured runner seconds per spec file (run `46467956783`, retries included),
 * and the spec files each shard runs.
 *
 * The comment on each group is its measured total.
 */
export const SHARD_SPECS: Record<number, readonly string[]> = {
  // 483 s — contact 290, header-fit 168, the rest 25.
  1: [
    'admin-authenticated.spec.ts',
    'contact.spec.ts',
    'edge-functions.spec.ts',
    'header-fit.spec.ts',
    'mobile-navigation.spec.ts',
    'wall-e.spec.ts',
  ],
  // 483 s — ice-alerts 300, header-content 144, the rest 39.
  2: [
    'core-journeys.spec.ts',
    'editability.spec.ts',
    'header-content.spec.ts',
    'ice-alerts.spec.ts',
    'primary-nav-order.spec.ts',
  ],
  // 483 s — account-entry 176, header-clearance 173, admin-content 92, rest 42.
  3: [
    'account-entry.spec.ts',
    'admin-content.spec.ts',
    'header-clearance.spec.ts',
    'instant.spec.ts',
    'link-integrity.spec.ts',
    'mfa-challenge.spec.ts',
    'structure.spec.ts',
    'visual-editor-shell.spec.ts',
  ],
  // 482 s — a11y 378, admin-crm 70, the rest 34.
  4: [
    'a11y.spec.ts',
    'admin-crm.spec.ts',
    'api-health.spec.ts',
    'newsletter-filter.spec.ts',
    'search.spec.ts',
    'theme-a11y.spec.ts',
    'theme-toggle.spec.ts',
  ],
};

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
