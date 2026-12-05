#!/usr/bin/env bun
/**
 * The two health views are two readers of one gate.
 *
 * `ice_provider_gate` owns the `provider = 'all' and until > now()` rule;
 * `ice_scan_health` and `ice_crawl_health` select the three fields from it.
 * This checks the **deployed database**, not the migration text: it reads all
 * three plus the active `all` row and fails when
 *
 *   - the two views disagree on any gate field,
 *   - either view stopped following `ice_provider_gate`,
 *   - the gate view and the active row disagree, or
 *   - a view reports a gate while no `all` row is active (or the reverse).
 *
 * Runs in the Supabase workflow after the migration is applied, so a view
 * edited in only one place fails the deploy instead of silently changing what
 * `/api/health` and the watchdog see.
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (service role).
 */
const supabaseUrl = (Bun.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const serviceKey = (Bun.env.SUPABASE_SECRET_KEY ?? '').trim();

if (!supabaseUrl || !serviceKey) {
  console.error('ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.');
  process.exit(1);
}

async function read(path) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}${text ? ` ${text.slice(0, 300)}` : ''}`);
  }
  return text ? JSON.parse(text) : [];
}

const gateFields = [
  'provider_throttled_until',
  'provider_throttle_kind',
  'provider_throttle_reason',
].join(',');

const failures = [];
const fail = (message) => failures.push(message);
const same = (a, b) => (a ?? null) === (b ?? null);

let scan;
let crawl;
let gateRows;
let activeRows;
try {
  [scan] = await read(`ice_scan_health?select=${gateFields}`);
  [crawl] = await read(`ice_crawl_health?select=${gateFields}`);
  gateRows = await read('ice_provider_gate?select=until,kind,reason');
  const now = encodeURIComponent(new Date().toISOString());
  activeRows = await read(
    `ice_provider_cooldowns?select=provider,until,kind,reason&provider=eq.all&until=gt.${now}`
  );
} catch (error) {
  console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

if (!scan || !crawl) {
  fail('one of the health views returned no row');
} else {
  if (!same(scan.provider_throttled_until, crawl.provider_throttled_until)) {
    fail('ice_scan_health and ice_crawl_health disagree on provider_throttled_until');
  }
  if (!same(scan.provider_throttle_kind, crawl.provider_throttle_kind)) {
    fail('ice_scan_health and ice_crawl_health disagree on provider_throttle_kind');
  }
  if (!same(scan.provider_throttle_reason, crawl.provider_throttle_reason)) {
    fail('ice_scan_health and ice_crawl_health disagree on provider_throttle_reason');
  }
}

if (gateRows.length > 1) {
  fail(`ice_provider_gate returned ${gateRows.length} rows; the all row is a primary key`);
}

if (activeRows.length > 1) {
  fail(`expected at most one active all row, found ${activeRows.length}`);
}

if (gateRows.length === 1) {
  const gate = gateRows[0];
  if (!scan || !crawl) {
    // The disagreement is already reported; still check the source row.
  } else {
    if (
      !same(gate.until, scan.provider_throttled_until) ||
      !same(gate.kind, scan.provider_throttle_kind) ||
      !same(gate.reason, scan.provider_throttle_reason)
    ) {
      fail('the health views do not follow ice_provider_gate');
    }
  }
  if (activeRows.length !== 1) {
    fail('ice_provider_gate has a row but no active all cooldown exists');
  } else if (!same(activeRows[0].until, gate.until)) {
    fail('ice_provider_gate does not match the active all cooldown until');
  }
} else {
  if (activeRows.length !== 0) {
    fail('ice_provider_gate is empty while an active all cooldown exists');
  }
  if (scan?.provider_throttled_until != null || crawl?.provider_throttled_until != null) {
    fail('a health view reports a gate while no active all cooldown exists');
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}

console.log(
  `OK: gate ${gateRows.length === 1 ? `closed until ${gateRows[0].until} (${gateRows[0].kind})` : 'open'}; both health views agree and follow ice_provider_gate`
);
