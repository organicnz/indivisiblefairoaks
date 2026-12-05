// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Source-level guards on the exhausted-candidate migration.
 *
 * The database is the only place the retry ceiling can be enforced for every
 * writer — the edge scan, the Next intake, and service_role posting to PostgREST
 * directly. These assertions pin the parts of the migration that make that true:
 * the terminal status exists, the stranded rows are moved into it before the
 * constraint is added, and the constraint forbids the shape that stranded them.
 *
 * A test that reads SQL is not a test that runs it; `migration-dryrun.mjs` applies
 * it, and production read-only queries confirm the backfill moved the real rows.
 */
const MIGRATION = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261205100000_ice_discovery_exhausted_state.sql'),
  'utf8'
);

describe('exhausted discovery migration', () => {
  it('makes exhausted a first-class status', () => {
    expect(MIGRATION).toMatch(
      /check \(status in \('pending', 'approved', 'rejected', 'exhausted'\)\)/
    );
  });

  it('backfills stranded rows and keeps their last failure reason', () => {
    expect(MIGRATION).toMatch(/set status = 'exhausted'/);
    expect(MIGRATION).toMatch(/where status = 'pending'\s+and attempt_count >= 6/);
    expect(MIGRATION).toContain("'retry limit reached: '");
    // A note that already names the limit is kept rather than double-prefixed.
    expect(MIGRATION).toContain("like 'retry limit reached:%'");
  });

  it('adds the invariant only after the backfill', () => {
    const backfill = MIGRATION.indexOf("set status = 'exhausted'");
    // Anchored on the ALTER itself: the name also appears in the drop-loop guard,
    // which runs before the backfill and would otherwise look like the constraint.
    const constraint = MIGRATION.indexOf(
      'add constraint ice_crawl_discoveries_pending_budget_check'
    );
    expect(backfill).toBeGreaterThan(-1);
    expect(constraint).toBeGreaterThan(-1);
    // Adding the CHECK first would fail on the very rows it exists to prevent.
    expect(constraint).toBeGreaterThan(backfill);
    expect(MIGRATION).toMatch(/check \(status <> 'pending' or attempt_count < 6\)/);
  });

  it('owns the ceiling in the function that spends the budget', () => {
    // The caller may ask for less, never for more: a larger value would leave a
    // row pending past the point every queue stops selecting it.
    expect(MIGRATION).toMatch(/least\(greatest\(coalesce\(p_max_attempts, 6\), 1\), 6\)/);
    expect(MIGRATION).toMatch(/then 'exhausted'/);
    expect(MIGRATION).toContain("set search_path = ''");
  });
});
