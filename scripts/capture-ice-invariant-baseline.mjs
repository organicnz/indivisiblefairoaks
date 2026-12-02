#!/usr/bin/env bun
/**
 * Capture the preservation identity baseline for the federal-lane invariant.
 *
 * The gate must prove that the named community reports, independent discovery
 * drafts, and independent-outlet reports still exist. Counts cannot prove
 * that: deleting a baseline row and inserting a different row with the same
 * count passes a floor. This script records the actual report IDs from the
 * hosted test database.
 *
 * This is a deliberate, reviewable operation:
 *
 *   bun scripts/capture-ice-invariant-baseline.mjs            # inspect counts
 *   bun scripts/capture-ice-invariant-baseline.mjs --write    # update the JSON
 *
 * Regenerate only when an identity change is intentional and accepted. Review
 * the diff before committing it; the gate will then require every recorded ID
 * to survive. The live gate itself never writes this file.
 *
 * The baseline is captured against the same hosted Supabase project the test
 * host serves. It does not touch the public feed or the federal policy.
 */
import { createClient } from '@supabase/supabase-js';
import path from 'node:path';
import { PRESERVED_INDEPENDENT_OUTLETS } from '../src/lib/ice-invariant-outlets.ts';
import { loadEnvLocal } from './load-env-local.mjs';
import { fetchAll } from './supabase-fetch-all.mjs';

const OUTPUT = path.resolve(process.cwd(), 'src/lib/ice-invariant-baseline.json');
const write = process.argv.includes('--write');

await loadEnvLocal({ path: path.resolve(process.cwd(), '.env.local') });
const supabaseUrl = (Bun.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const secretKey = (
  Bun.env.SUPABASE_SECRET_KEY ??
  Bun.env.SUPABASE_SERVICE_ROLE_KEY ??
  ''
).trim();

if (!supabaseUrl || !secretKey) {
  throw new Error('missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

const store = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const reports = await fetchAll(
  store,
  'ice_source_reports',
  'id,publication_status,provenance,source_name'
);

const publishedCommunityReportIds = uniqueSorted(
  reports
    .filter((report) => report.publication_status === 'published')
    .map((report) => report.id)
);
const discoveryDraftIds = uniqueSorted(
  reports
    .filter(
      (report) =>
        report.publication_status === 'draft' && report.provenance === 'discovery'
    )
    .map((report) => report.id)
);

const outletReportIds = {};
for (const outlet of PRESERVED_INDEPENDENT_OUTLETS) {
  const ids = uniqueSorted(
    reports
      .filter(
        (report) =>
          typeof report.source_name === 'string' &&
          report.source_name.toLowerCase().includes(outlet.toLowerCase())
      )
      .map((report) => report.id)
  );
  if (ids.length === 0) {
    throw new Error(`refusing to write a baseline with no ${outlet} report ids`);
  }
  outletReportIds[outlet] = ids;
}

if (publishedCommunityReportIds.length === 0) {
  throw new Error('refusing to write a baseline with no published community report ids');
}
if (discoveryDraftIds.length === 0) {
  throw new Error('refusing to write a baseline with no discovery draft ids');
}

const baseline = {
  _comment:
    'Preservation identities for the federal-lane invariant. Regenerate deliberately with `bun scripts/capture-ice-invariant-baseline.mjs --write`, review the diff, and commit it. The gate fails if any recorded report id is deleted or changes publication state/source.',
  _capturedAt: new Date().toISOString(),
  _capturedFrom: 'hosted Supabase test project served at https://test.indivisiblefairoaks.org',
  _counts: {
    publishedCommunityReports: publishedCommunityReportIds.length,
    independentDiscoveryDrafts: discoveryDraftIds.length,
    outletReports: Object.fromEntries(
      Object.entries(outletReportIds).map(([outlet, ids]) => [outlet, ids.length])
    ),
  },
  publishedCommunityReportIds,
  discoveryDraftIds,
  outletReportIds,
};

const summary = {
  publishedCommunityReports: publishedCommunityReportIds.length,
  independentDiscoveryDrafts: discoveryDraftIds.length,
  outletReports: baseline._counts.outletReports,
  output: path.relative(process.cwd(), OUTPUT),
};

if (!write) {
  console.log(JSON.stringify({ ...summary, write: false }, null, 2));
  console.log('\nDry run only. Re-run with --write to replace the checked-in baseline.');
} else {
  await Bun.write(OUTPUT, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(JSON.stringify({ ...summary, write: true }, null, 2));
}

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}
