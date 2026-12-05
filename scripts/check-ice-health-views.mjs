#!/usr/bin/env bun
/**
 * The two health views are two readers of one gate.
 *
 * `ice_provider_gate` owns the `provider = 'all' and until > now()` rule;
 * `ice_scan_health` and `ice_crawl_health` select the three fields from it.
 * This checks the **deployed database** and the migration that defines it:
 *
 *   - the latest migration definition of each view must reference
 *     `ice_provider_gate`, so a view cannot re-derive the rule and still pass;
 *   - the two views must return identical gate fields;
 *   - both must equal `ice_provider_gate`, or all be null when it is empty.
 *
 * The gate can expire between the reads, so an inconsistent snapshot is taken
 * once more before it is reported; the alternative is a deploy that fails on a
 * cooldown boundary. Runs in the Supabase workflow after the migration is
 * applied, with the repository checked out for the definition check.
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

const failures = [];
const fail = (message) => failures.push(message);

const VIEWS = ['ice_scan_health', 'ice_crawl_health'];
const GATE_FIELDS = 'provider_throttled_until,provider_throttle_kind,provider_throttle_reason';

const viewShape = (row) => [
  row?.provider_throttled_until ?? null,
  row?.provider_throttle_kind ?? null,
  row?.provider_throttle_reason ?? null,
];
const gateShape = (row) => [row?.until ?? null, row?.kind ?? null, row?.reason ?? null];
const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
const allNull = (shape) => shape.every((value) => value === null);

/**
 * The latest definition of a view in the applied migration set. Migrations are
 * sorted, so the last match is the definition the database ran.
 */
async function latestDefinition(view) {
  const files = [...new Bun.Glob('supabase/migrations/*.sql').scanSync()].sort();
  const definition = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?view\\s+public\\."?${view}"?\\b`,
    'gi'
  );
  let found = null;
  for (const file of files) {
    const text = await Bun.file(file).text();
    definition.lastIndex = 0;
    let match = definition.exec(text);
    // A migration may redefine the same view; the last definition in the last
    // file is the one the database ran.
    while (match) {
      const end = text.indexOf(';', match.index);
      if (end >= 0) found = { file, body: text.slice(match.index, end) };
      match = definition.exec(text);
    }
  }
  return found;
}

for (const view of VIEWS) {
  const definition = await latestDefinition(view);
  if (!definition) {
    fail(`no create view public.${view} found in supabase/migrations`);
  } else if (!definition.body.includes('ice_provider_gate')) {
    fail(`${definition.file} defines ${view} without selecting from ice_provider_gate`);
  }
}

async function snapshot() {
  const [scanRows, crawlRows, gateRows] = await Promise.all([
    read(`ice_scan_health?select=${GATE_FIELDS}`),
    read(`ice_crawl_health?select=${GATE_FIELDS}`),
    read('ice_provider_gate?select=until,kind,reason'),
  ]);
  return {
    scan: scanRows[0],
    crawl: crawlRows[0],
    gate: gateRows[0] ?? null,
    gateCount: gateRows.length,
  };
}

const consistent = (snap) =>
  Boolean(snap.scan) &&
  Boolean(snap.crawl) &&
  snap.gateCount <= 1 &&
  same(viewShape(snap.scan), viewShape(snap.crawl)) &&
  (snap.gate ? same(viewShape(snap.scan), gateShape(snap.gate)) : allNull(viewShape(snap.scan)));

let snap;
try {
  snap = await snapshot();
  if (!consistent(snap)) {
    // A gate expiring between the reads is not a disagreement. One retry makes
    // the check deterministic at the boundary; a persistent difference fails.
    await new Promise((resolve) => setTimeout(resolve, 750));
    snap = await snapshot();
  }
} catch (error) {
  console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

if (snap.gateCount > 1) {
  fail(`ice_provider_gate returned ${snap.gateCount} rows; the all row is a primary key`);
}

if (!snap.scan || !snap.crawl) {
  fail('one of the health views returned no row');
} else {
  if (!same(viewShape(snap.scan), viewShape(snap.crawl))) {
    fail('ice_scan_health and ice_crawl_health disagree on the gate fields');
  }
  if (snap.gate) {
    if (!same(viewShape(snap.scan), gateShape(snap.gate))) {
      fail('the health views do not follow ice_provider_gate');
    }
  } else if (!allNull(viewShape(snap.scan))) {
    fail('a health view reports a gate while ice_provider_gate is empty');
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}

console.log(
  `OK: gate ${snap.gate ? `closed until ${snap.gate.until} (${snap.gate.kind})` : 'open'}; both views agree, follow ice_provider_gate, and their migrations select it`
);
