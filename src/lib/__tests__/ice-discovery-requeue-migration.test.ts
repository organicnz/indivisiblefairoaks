// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ICE_DISCOVERY_MAX_ATTEMPTS,
  ICE_DISCOVERY_MAX_REQUEUES,
  ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS,
} from '@/lib/ice-crawl-types';

/**
 * Source-level guards on the requeue-cycle migration.
 *
 * The policy lives in SQL because every writer has to share it. These
 * assertions pin the parts that make exhaustion cyclic instead of terminal:
 * the clock columns, the fresh budget, the terminal skip, and the defaults the
 * TypeScript callers pass. They do not execute the function — the production
 * requeue and the focused unit tests on the watchdog cover the behavior.
 */
const MIGRATION = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261209180000_ice_discovery_requeue_cycles.sql'),
  'utf8'
);

describe('discovery requeue migration', () => {
  it('adds the requeue clock and backfills rows that were already terminal', () => {
    expect(MIGRATION).toMatch(/add column if not exists requeue_count integer not null default 0/);
    expect(MIGRATION).toMatch(/add column if not exists exhausted_at timestamptz/);
    expect(MIGRATION).toMatch(
      /set exhausted_at = coalesce\(exhausted_at, last_attempt_at, discovered_at, now\(\)\)/
    );
    expect(MIGRATION).toMatch(/where status = 'exhausted'/);
  });

  it('stamps exhausted_at in the function that spends the last attempt', () => {
    expect(MIGRATION).toMatch(/then now\(\)/);
    expect(MIGRATION).toMatch(/else d\.exhausted_at/);
    // The pending-at-the-ceiling invariant is unchanged.
    expect(MIGRATION).toMatch(/where d\.id = p_id\s+and d\.status = 'pending'/);
  });

  it('requeues with a fresh budget, a higher cycle count, and no stale attempt', () => {
    expect(MIGRATION).toMatch(/set status = 'pending'/);
    expect(MIGRATION).toMatch(/attempt_count = 0/);
    expect(MIGRATION).toMatch(/requeue_count = d\.requeue_count \+ 1/);
    expect(MIGRATION).toMatch(/exhausted_at = null/);
    expect(MIGRATION).toMatch(/last_attempt_at = null/);
    expect(MIGRATION).toMatch(/requeued for retry cycle/);
  });

  it('terminally skips a candidate after the last cycle with the reason kept', () => {
    expect(MIGRATION).toMatch(/set status = 'rejected'/);
    expect(MIGRATION).toMatch(/auto: skipped after/);
    expect(MIGRATION).toMatch(/last failure:/);
    // A terminal row is a decision, not a pending row nobody can select.
    expect(MIGRATION).toMatch(/reviewed_at = now\(\)/);
  });

  it('bounds both cycle branches through the effective clock', () => {
    // The two predicates are the policy: below the maximum requeues, at or
    // above it terminally skips. The due predicate uses the same coalesce as
    // the partial index, so a row with a missing timestamp is still selected.
    expect(MIGRATION).toMatch(/due\.requeue_count < max_requeues/);
    expect(MIGRATION).toMatch(/due\.requeue_count >= max_requeues/);
    expect(MIGRATION).toMatch(
      /coalesce\(d\.exhausted_at, d\.last_attempt_at, d\.discovered_at\) <= now\(\) - cooldown/
    );
  });

  it('keeps the Edge intake on the same policy', () => {
    // The Edge function cannot import the TypeScript constants (its Deno
    // bundle does not resolve the `@/` alias), so the literals are pinned to
    // them here. A policy change that misses this caller fails the test.
    const edge = readFileSync(
      resolve(process.cwd(), 'supabase/functions/ice-scan/index.ts'),
      'utf8'
    );
    expect(edge).toContain(`p_cooldown: '${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours'`);
    expect(edge).toContain(`p_max_requeues: ${ICE_DISCOVERY_MAX_REQUEUES}`);
  });

  it('keeps the SQL defaults in step with the TypeScript callers', () => {
    expect(MIGRATION).toContain(`interval '${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours'`);
    expect(MIGRATION).toMatch(
      new RegExp(`p_max_requeues integer default ${ICE_DISCOVERY_MAX_REQUEUES}`)
    );
    // The ceiling and the requeue maximum are different numbers on purpose:
    // six attempts per cycle, three cycles.
    expect(ICE_DISCOVERY_MAX_ATTEMPTS).toBe(6);
    expect(ICE_DISCOVERY_MAX_REQUEUES).toBe(3);
  });

  it('exposes the function to service_role only and indexes the scan', () => {
    expect(MIGRATION).toMatch(
      /revoke all on function\s+public\.requeue_exhausted_ice_crawl_discoveries\(integer, interval, integer\)\s+from public, anon, authenticated/
    );
    expect(MIGRATION).toMatch(
      /grant execute on function\s+public\.requeue_exhausted_ice_crawl_discoveries\(integer, interval, integer\)\s+to service_role/
    );
    expect(MIGRATION).toContain('ice_crawl_discoveries_exhausted_due_idx');
  });
});
