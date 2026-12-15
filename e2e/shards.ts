/**
 * Measured four-way partition of the Playwright suite.
 *
 * Playwright's `--shard=N/4` balances by test count; cost is not count. The
 * weights below are the pinned-host per-spec seconds from the four
 * `playwright-timings-*` artifacts of CI run 47961622802 (2026-12-08), which
 * ran the 155-test delivery suite: 26 spec files, 154 spec tests (153 passed,
 * 1 intentionally skipped) plus the one `auth.setup.ts` test. That run measured
 * 264.4 s of spec test time and 10.3 s of setup. The one-decimal weights below
 * total 346.5 s: the CI seconds plus 5.2 s locally for the new account-entry
 * tests, the repeated-send assertion, the sign-in tab keyboard test and the
 * login error-copy surface test, a 20.0 s allowance for the opt-in MFA
 * lifecycle spec (23.4 s locally including the setup project), and a 28.0 s
 * allowance for the account repeated-load spec, which now runs both roles by
 * default, and 10.0 s for the cookie-shape and bounce-recovery spec. The media
 * spec's 30.0 s covers one real upload seed, three page loads, the real storage
 * listing, a 3 s network-shaped guard window and the delete cleanup; it is an
 * allowance from the local run, not a pinned-host measurement. The current
 * suite is 187 tests (183 passed, 4 skipped — the runs that need
 * `E2E_ALLOW_DB_WRITES=1` among them); the next CI artifact should replace the
 * local allowance with its own measurement.
 *
 * The unit suite on this tree passed 487 files in 119.95 s with
 * `bun --bun vitest run`.
 *
 * Local seconds are not used for the pinned-host weights, except for the new
 * account-entry coverage: the pinned `ram-4g` host has different costs (for
 * example, the local a11y run was 29.6 s, while CI measured 47.6 s). The guards
 * below run at config load and refuse a partition the cost model cannot
 * justify.
 */

/** Number of `build-e2e-test` jobs. The job name and this value must agree. */
export const SHARD_COUNT = 4;

/** A spec this expensive gets a shard of its own, with only cheap neighbours. */
export const HEAVY_SPEC_SECONDS = 60;

/** How far the heaviest shard may sit above the mean before the config refuses. */
export const MAX_SHARD_IMBALANCE = 1.25;

/**
 * Pinned-host spec seconds per file from CI run 47961622802, retries included.
 *
 * The one exception is `account-entry.spec.ts`: its 14.0 s CI measurement
 * covered the ten tests before the new account-entry coverage was added; the
 * 5.2 s local measurement for the read-failure test, the initial-unreadable
 * test, the repeated-send assertion, the sign-in tab keyboard test (0.264 s)
 * and the login error-copy surface test (1.2 s) is included here (14.0 + 5.2 =
 * 19.2).
 * The setup test is separate: `auth.setup.ts` measured 10.3 s and is paid by
 * the shards that select `admin-authenticated.spec.ts` or
 * `visual-editor-shell.spec.ts`.
 * Per-file worker startup adds 3–4 s per shard and is deliberately not part of
 * the weights. The three authenticated specs (`admin-authenticated`,
 * `mfa-challenge`, `visual-editor-shell`) run against the one seeded
 * MFA-enrolled admin fixture; `admin-authenticated` and `visual-editor-shell`
 * read the storage state written by the setup project, while `mfa-challenge`
 * signs in directly so it can observe the step-up redirect. The admin create/edit/delete test inside `admin-authenticated`
 * stays skipped unless `E2E_ALLOW_DB_WRITES=1` and contributes no time on the
 * default run.
 */
export const SPEC_SECONDS: Readonly<Record<string, number>> = {
  'a11y.spec.ts': 47.6,
  'ice-alerts.spec.ts': 68.4,
  'structure.spec.ts': 19.2,
  'editability.spec.ts': 12.7,
  'theme-a11y.spec.ts': 14.9,
  'contact.spec.ts': 6.8,
  'header-fit.spec.ts': 9.2,
  'theme-toggle.spec.ts': 3.0,
  'core-journeys.spec.ts': 4.1,
  'header-clearance.spec.ts': 3.2,
  'account-entry.spec.ts': 19.2,
  'search.spec.ts': 1.5,
  'mobile-navigation.spec.ts': 2.1,
  'instant.spec.ts': 1.5,
  'admin-content.spec.ts': 2.2,
  'admin-crm.spec.ts': 1.8,
  'link-integrity.spec.ts': 1.3,
  'wall-e.spec.ts': 2.0,
  'edge-functions.spec.ts': 3.2,
  'header-content.spec.ts': 0.8,
  'newsletter-filter.spec.ts': 0.9,
  'api-health.spec.ts': 0.7,
  'renamed-page-redirect.spec.ts': 0.5,
  // One wildcard navigation, one intercepted OTP request. Locally measured
  // within the 3–5 s band; 4.0 keeps the shard arithmetic conservative.
  'auth-redirect-origin.spec.ts': 4.0,
  // 26.2 s from CI run 47961622802 plus 5.8 s for the Markdown-paste test,
  // which pastes into a new post and asserts the blocks the parser built. It
  // writes nothing, so it runs in the default suite; the 5.8 s is a local
  // allowance (the run measured 14.0 s including the 10.3 s setup) rounded up
  // for a slower runner.
  'admin-authenticated.spec.ts': 32.0,
  'primary-nav-order.spec.ts': 0.5,
  'visual-editor-shell.spec.ts': 20.0,
  // One row insertion, three columns, four blocks and two reorders through the
  // rendered controls, then the captured autosave parse. This is a local
  // allowance; the next timing artifact should replace it.
  'composer-row-editor.spec.ts': 20.0,
  'mfa-challenge.spec.ts': 11.5,
  // Disposable-account lifecycle. Skips without `E2E_ALLOW_DB_WRITES=1`, so
  // the CI cost is its worker startup only; 20.0 s is the measured enabled run
  // (create user, two enrollments, one removal; 23.4 s including setup),
  // rounded down and kept here so an opt-in run still lands in a balanced
  // shard.
  'mfa-lifecycle.spec.ts': 20.0,
  // Seeded admin and seeded member, each signing in and loading /account four
  // times. Both halves run by default; the 28.0 s is the measured local time
  // including the setup project, rounded up for a slower CI runner.
  'account-load.spec.ts': 28.0,
  // Real upload seed, composer pick, stale-selection guard and inline focus.
  // The guard deliberately shapes the network for 3 s, so this is not a cheap
  // spec; the next timing artifact should replace this allowance.
  'media-selection.spec.ts': 30.0,
  // Two cookie-shape tests and one forced bounce recovery. The recovery test
  // signs in at AAL1 and stays on the public site; it never runs an MFA verify,
  // so it does not participate in the session-revocation rule.
  'auth-session-cookie.spec.ts': 10.0,
  // The link-gate banner: one bulletin that is never saved (no write) plus an
  // opt-in page/overlay half that skips without `E2E_ALLOW_DB_WRITES=1`. The
  // default half measured 5.0 s locally; 12.0 leaves room for a slower runner.
  'link-gate.spec.ts': 12.0,
};

/**
 * Specs that consume the storage state written by `e2e/auth.setup.ts`.
 *
 * `mfa-challenge.spec.ts` also uses the seeded admin, but it signs in through
 * the form so it can observe the step-up redirect; it does not read the state.
 */
export const ADMIN_SESSION_SPECS = [
  'admin-authenticated.spec.ts',
  'visual-editor-shell.spec.ts',
  'composer-row-editor.spec.ts',
  'media-selection.spec.ts',
  'link-gate.spec.ts',
] as const;

/**
 * Does this spec path name a spec the declaration lists?
 *
 * Playwright reports a spec as a path (`**\/admin-authenticated.spec.ts` in
 * `testMatch`, a plain filename on disk), so both spellings have to match. One
 * predicate, because the declaration's consumer and its guard must agree on
 * what "declared" means.
 */
function namesSpec(file: string, spec: string): boolean {
  return file === spec || file.endsWith(`/${spec}`);
}

/**
 * Whether a selected set of specs needs the setup project.
 *
 * A null selection is a full local run, which includes the admin suite. A
 * shard that does not select it omits the setup project entirely, rather than
 * running the credential and TOTP flow for a storage file nothing reads.
 */
export function needsAdminSession(specFiles: readonly string[] | null): boolean {
  if (specFiles === null) return true;
  return specFiles.some((file) => ADMIN_SESSION_SPECS.some((spec) => namesSpec(file, spec)));
}

/**
 * `ADMIN_SESSION_SPECS` and the specs that actually read the storage state are
 * the same set.
 *
 * `needsAdminSession()` is what decides whether a shard starts the setup
 * project, and it reads the declaration above rather than the specs. A new spec
 * that calls `test.use({ storageState })` without joining the declaration would
 * run in a shard that omits the setup project, and fail with
 * `Error reading storage state from …` naming neither file — or, worse, be
 * added to a shard that does run setup and pass by accident. The other
 * direction matters too: a stale entry makes some shard pay for a sign-in/TOTP
 * flow nothing consumes.
 *
 * The scan matches the property form (`storageState:`) and the shorthand
 * (`{ storageState }`) — the two shapes this repository's specs use. It is a
 * text scan, not a parse, and the comment says so: a spec that spread the
 * option in (`test.use({ ...options })`) or received it from a helper is
 * invisible to it, and a comment written as `// storageState: …` would match.
 * Both directions fail loudly at config load with the file named, which is the
 * property that matters — the alternative is a storage-state ENOENT on a shard
 * that never ran the setup project.
 *
 * Called by `playwright.config.ts` on load, next to `assertPartitionCovers()`,
 * with every spec's source read from disk.
 */
export function assertAdminSessionSpecs(specSources: ReadonlyMap<string, string>): void {
  const usesStorageState = [...specSources]
    .filter(([, source]) => /storageState\s*[:,}]/.test(source))
    .map(([file]) => file);

  const undeclared = usesStorageState.filter(
    (file) => !ADMIN_SESSION_SPECS.some((spec) => namesSpec(file, spec))
  );
  const stale = ADMIN_SESSION_SPECS.filter((spec) => !usesStorageState.includes(spec));
  const unassigned = ADMIN_SESSION_SPECS.filter(
    (spec) => !Object.values(SHARD_SPECS).flat().includes(spec)
  );
  // A successful MFA verify revokes every other session of the user. Two shards
  // that both run the setup project would therefore race two verifies, and the
  // later one would revoke the storage state the first just wrote. Keep every
  // storage consumer in exactly one shard so one setup and one verification
  // order exist.
  const adminShards = Object.entries(SHARD_SPECS).filter(([, files]) =>
    files.some((file) => ADMIN_SESSION_SPECS.some((spec) => namesSpec(file, spec)))
  );

  const problems: string[] = [];
  if (undeclared.length > 0) {
    problems.push(
      `these specs read the setup storage state but are not in ADMIN_SESSION_SPECS: ${undeclared.join(', ')}`
    );
  }
  if (stale.length > 0) {
    problems.push(
      `ADMIN_SESSION_SPECS lists specs that never read storageState: ${stale.join(', ')}`
    );
  }
  if (unassigned.length > 0) {
    problems.push(
      `ADMIN_SESSION_SPECS lists specs missing from SHARD_SPECS: ${unassigned.join(', ')}`
    );
  }
  if (adminShards.length !== 1) {
    problems.push(
      `the storage specs must share exactly one shard, but are spread over ${adminShards.map(([shard]) => shard).join(', ') || 'none'}: a second setup runs a concurrent MFA verify and revokes the first session`
    );
  }
  if (problems.length > 0) {
    throw new Error(
      'E2E admin session contract is broken — the wrong shards would start or skip the setup project:\n' +
        problems.map((problem) => `  ${problem}`).join('\n') +
        '\nFix e2e/shards.ts so ADMIN_SESSION_SPECS matches the specs that set `storageState`.'
    );
  }
}

/**
 * The spec files each shard runs. The comment on each group is its total from
 * `SPEC_SECONDS`.
 *
 * The partition is data, not logic, so a new spec file must be added here. The
 * config checks coverage on load and throws instead of silently dropping it.
 */
export const SHARD_SPECS: Record<number, readonly string[]> = {
  // 91.0 s — the expensive ICE sweep, four cheap navigation/link checks, the
  // renamed-page redirect and the account-entry flow (which signs in itself
  // and needs no setup project).
  1: [
    'ice-alerts.spec.ts',
    'primary-nav-order.spec.ts',
    'api-health.spec.ts',
    'renamed-page-redirect.spec.ts',
    'header-content.spec.ts',
    'newsletter-filter.spec.ts',
    'account-entry.spec.ts',
  ],
  // 94.8 s — the two-route axe sweep, the structure sweep and the account
  // load spec (also self-signing).
  2: ['a11y.spec.ts', 'structure.spec.ts', 'account-load.spec.ts'],
  // 125.5 s plus 10.3 s of setup — the authenticated/admin surface together.
  // All storage consumers live here: the config's `admin-session` project runs
  // them before this shard's MFA verifies, so the seeded session is still valid.
  3: [
    'admin-authenticated.spec.ts',
    'visual-editor-shell.spec.ts',
    'composer-row-editor.spec.ts',
    'media-selection.spec.ts',
    'link-gate.spec.ts',
    'mfa-challenge.spec.ts',
  ],
  // 103.5 s — the remaining public-surface, header and API specs, plus the
  // opt-in MFA lifecycle (which skips by default and then costs only startup).
  4: [
    'editability.spec.ts',
    'theme-a11y.spec.ts',
    'header-fit.spec.ts',
    'contact.spec.ts',
    'core-journeys.spec.ts',
    'header-clearance.spec.ts',
    'edge-functions.spec.ts',
    'admin-content.spec.ts',
    'mobile-navigation.spec.ts',
    'wall-e.spec.ts',
    'admin-crm.spec.ts',
    'instant.spec.ts',
    'search.spec.ts',
    'link-integrity.spec.ts',
    'auth-redirect-origin.spec.ts',
    'mfa-lifecycle.spec.ts',
    'theme-toggle.spec.ts',
    'auth-session-cookie.spec.ts',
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
        'Re-derive e2e/shards.ts from a measured run (see docs/ci-runners.md).'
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
    return !Number.isFinite(seconds) || seconds <= 0;
  });
  if (invalid.length > 0) {
    throw new Error(
      `E2E shard weights must be finite and positive; invalid: ${invalid.join(', ')}. ` +
        'A zero or NaN weight would let an unmeasured spec in and understate its shard.'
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
        'Re-derive the groups from SPEC_SECONDS (see docs/ci-runners.md, Rebalancing).'
    );
  }
}
