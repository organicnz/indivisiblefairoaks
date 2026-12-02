#!/usr/bin/env bun
/**
 * Post-deploy federal-lane invariant gate.
 *
 * Against a live environment, this asserts all of the following:
 *   - /api/ice-rapid has no `official` or `officialReleases` lane;
 *   - ice_rapid_feed_cache row(s) contain no official items;
 *   - no enabled federal newsroom source remains;
 *   - no federal report or page remains;
 *   - published community reports, the independent discovery-draft baseline,
 *     the disabled discovery sentinel, Fox News, and Newsweek are preserved.
 *
 * Preservation is identity-based against src/lib/ice-invariant-baseline.json.
 * A fixture may set `"extendsBaseline": true` and list baseline report ids to
 * delete in `deletedBaselineIds`; the runner materializes the checked-in
 * identities and then applies the deletion. This keeps negative fixtures
 * compact without weakening the same evaluator.
 *
 * The evaluator lives in src/lib/ice-invariant.ts so the same assertions are
 * exercised by the unit suite. The planner it calls owns the federal URL
 * policy; this runner does not duplicate the domain list.
 *
 * Live:
 *   bun run ice:invariant -- --site-url=https://test.indivisiblefairoaks.org
 *
 * Negative fixtures (they never touch the live database):
 *   bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-official.json
 *   bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-missing-baseline.json
 *   bun scripts/check-ice-invariant.mjs --fixture scripts/fixtures/ice-invariant-errors-only.json
 */
import { createClient } from '@supabase/supabase-js';
import path from 'node:path';
import { materializeIceInvariantFixture } from '../src/lib/ice-invariant-fixture.ts';
import { evaluateIceInvariant } from '../src/lib/ice-invariant.ts';
import { loadEnvLocal } from './load-env-local.mjs';
import { fetchAll } from './supabase-fetch-all.mjs';

const argv = process.argv.slice(2);
const fixturePath = flagValue('--fixture');
const siteUrlArg = flagValue('--site-url');

try {
  if (fixturePath) {
    await runFixture(fixturePath);
  } else {
    await runLive(siteUrlArg || Bun.env.NEXT_PUBLIC_SITE_URL || '');
  }
} catch (error) {
  console.error(`ICE invariant gate failed to run: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

async function runFixture(file) {
  const parsed = JSON.parse(await Bun.file(file).text());
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('fixture must be a JSON object');
  }
  const input = parsed.extendsBaseline ? materializeIceInvariantFixture(parsed) : parsed;
  report(evaluateIceInvariant(input), `fixture ${file}`);
}

async function runLive(siteUrl) {
  if (!siteUrl) {
    throw new Error('pass --site-url=https://… or set NEXT_PUBLIC_SITE_URL');
  }
  let parsedSite;
  try {
    parsedSite = new URL(siteUrl);
  } catch {
    throw new Error(`invalid --site-url: ${siteUrl}`);
  }
  if (!['http:', 'https:'].includes(parsedSite.protocol)) {
    throw new Error('--site-url must be an absolute http(s) URL');
  }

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

  const endpoint = new URL('/api/ice-rapid', parsedSite).toString();
  const response = await fetch(endpoint, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`GET ${endpoint} returned HTTP ${response.status}`);
  }
  const publicPayload = await response.json();

  const store = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const [cacheRows, sources, pages, reports] = await Promise.all([
    fetchAll(store, 'ice_rapid_feed_cache', 'id,payload'),
    fetchAll(store, 'ice_crawl_sources', 'id,url,label,enabled'),
    fetchAll(store, 'ice_crawl_pages', 'id,source_id,url,final_url'),
    fetchAll(
      store,
      'ice_source_reports',
      'id,source_id,page_id,source_url,publication_status,provenance,source_name'
    ),
  ]);

  report(
    evaluateIceInvariant({
      publicPayload,
      cacheRows,
      sources,
      pages,
      reports,
    }),
    endpoint
  );
}

function report(result, target) {
  console.log(`ICE federal-lane invariant — ${result.ok ? 'PASS' : 'FAIL'} (${target})`);
  console.log(JSON.stringify(result.summary, null, 2));
  if (!result.ok) {
    for (const failure of result.failures) console.error(`FAIL: ${failure}`);
    process.exit(1);
  }
}

function flagValue(name) {
  const prefix = `${name}=`;
  const inline = argv.find((argument) => argument.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] ?? '' : '';
}
