#!/usr/bin/env bun
/**
 * Hard-delete residual federal newsroom records from the ICE crawl store.
 *
 * The migration is the authority for *future* writes; this tool is for a
 * database that still contains the publisher lanes from before that migration
 * was applied. It is deliberately not an admin action in the app: it needs the
 * service-role key, writes a compressed backup first, and defaults to a
 * read-only plan.
 *
 * Dry run:
 *   bun run ice:cleanup:federal
 *
 * Apply (the confirmation must equal the Supabase project ref):
 *   bun run ice:cleanup:federal -- --apply --confirm <project-ref>
 *
 * The plan keeps the disabled `Nationwide web discovery` sentinel and its
 * independent draft reports. It deletes only federal-domain publisher sources,
 * pages, reports, federal discoveries, the retired rapid-feed lane, and every
 * retired official-lane label. Community reporting is preserved.
 */
import { createClient } from '@supabase/supabase-js';
import { chmod, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  clearFederalLaneFromRapidPayload,
  FEDERAL_FEED_COPY_KEYS,
  isRetiredFederalCopyKey,
  planFederalIceCleanup,
  rapidPayloadHasFederalLane,
  RETIRED_OFFICIAL_COPY_PREFIXES,
  scrubFederalFeedCopy,
} from '../src/lib/ice-federal-cleanup.ts';
import { loadEnvLocal } from './load-env-local.mjs';

const PAGE_SIZE = 1_000;
const DELETE_CHUNK_SIZE = 100;
const CACHE_ID = 'current';
const QUIESCE_MS = 5_000;

const argv = process.argv.slice(2);
const apply = argv.includes('--apply');
const confirm = flagValue('--confirm');
const backupFlag = flagValue('--backup');

await loadEnvLocal({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = (Bun.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const secretKey = (Bun.env.SUPABASE_SECRET_KEY ?? Bun.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

if (!supabaseUrl || !secretKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.');
  process.exit(1);
}

const projectRef = projectRefFromUrl(supabaseUrl);
if (!projectRef) {
  console.error('Could not derive a Supabase project ref from NEXT_PUBLIC_SUPABASE_URL.');
  process.exit(1);
}

if (apply && confirm !== projectRef) {
  console.error(`Refusing to delete: pass --confirm ${projectRef} with --apply.`);
  process.exit(1);
}

const store = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

try {
  await main();
} catch (error) {
  console.error(`Cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

async function main() {
  const initialInput = await loadCleanupInput();
  const initialPlan = planFederalIceCleanup(initialInput);
  const initialCache = await readCache();
  const initialDataPoints = await readDataPoints();

  printPlan(initialPlan, initialCache, initialDataPoints);

  if (!apply) {
    console.log('\nRead-only plan complete. Re-run with --apply --confirm <project-ref> to write.');
    return;
  }

  const backupPath = path.resolve(
    backupFlag ||
      path.join(
        'scratch',
        `ice-federal-cleanup-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}.json.gz`
      )
  );
  if (existsSync(backupPath)) {
    throw new Error(`Backup path already exists: ${backupPath}`);
  }

  const originalSources =
    initialPlan.sources.length === 0
      ? []
      : await fetchByIds(
          'ice_crawl_sources',
          initialPlan.sources.map((source) => source.id)
        );

  let finalInput = initialInput;
  let finalPlan = initialPlan;
  if (initialPlan.sources.length > 0) {
    await setSourcesEnabled(
      initialPlan.sources.map((source) => source.id),
      false
    );
    console.log('\nDisabled the selected publisher lanes before backup.');
    try {
      await sleep(QUIESCE_MS);
      ({ input: finalInput, plan: finalPlan } = await waitForStablePlan());
    } catch (error) {
      await setSourcesEnabled(
        initialPlan.sources.map((source) => source.id),
        true
      );
      throw error;
    }
    console.log(
      `Post-quiesce plan: ${finalPlan.sources.length} sources, ${finalPlan.pages.length} pages, ` +
        `${finalPlan.reports.length} reports, ${finalPlan.discoveries.length} discoveries.`
    );
  }

  let cache;
  let dataPoints;
  try {
    cache = await readCache();
    dataPoints = await readDataPoints();
    const backup = await buildBackup(finalPlan, cache, dataPoints, originalSources);
    await mkdir(path.dirname(backupPath), { recursive: true });
    const compressed = Bun.gzipSync(JSON.stringify(backup));
    await Bun.write(backupPath, compressed);
    await chmod(backupPath, 0o600);
    console.log(`\nBackup written: ${backupPath} (${formatBytes(compressed.byteLength)})`);
  } catch (error) {
    await setSourcesEnabled(
      finalPlan.sources.map((source) => source.id),
      true
    );
    throw error;
  }

  await deleteIds(
    'ice_source_reports',
    finalPlan.reports.map((report) => report.id)
  );
  await deleteIds(
    'ice_crawl_pages',
    finalPlan.pages.map((page) => page.id)
  );
  await deleteIds(
    'ice_crawl_discoveries',
    finalPlan.discoveries.map((discovery) => discovery.id)
  );
  await deleteIds(
    'ice_crawl_sources',
    finalPlan.sources.map((source) => source.id)
  );

  if (cache && rapidPayloadHasFederalLane(cache.payload)) {
    const cleaned = clearFederalLaneFromRapidPayload(cache.payload);
    const { error } = await store
      .from('ice_rapid_feed_cache')
      .update({ payload: cleaned, fetched_at: new Date().toISOString() })
      .eq('id', CACHE_ID);
    if (error) throw new Error(`rapid cache cleanup: ${error.message}`);
    console.log('Cleared the retired federal lane from ice_rapid_feed_cache.');
  } else if (cache) {
    console.log('ice_rapid_feed_cache already has no federal lane.');
  }

  for (const point of dataPoints) {
    if (isRetiredFederalCopyKey(point.key)) {
      const { error } = await store.from('data_points').delete().eq('key', point.key);
      if (error) throw new Error(`retired data point ${point.key} cleanup: ${error.message}`);
      console.log(`Deleted retired ${point.key}.`);
      continue;
    }
    const value = scrubFederalFeedCopy(point.key, point.value);
    if (value === point.value) continue;
    const { error } = await store.from('data_points').update({ value }).eq('key', point.key);
    if (error) throw new Error(`data point ${point.key} cleanup: ${error.message}`);
    console.log(`Scrubbed ${point.key}.`);
  }

  await verifyClean(finalPlan, finalInput);
}

async function loadCleanupInput() {
  const [sources, pages, reports, discoveries] = await Promise.all([
    fetchAll('ice_crawl_sources', 'id,url,label,enabled'),
    fetchAll('ice_crawl_pages', 'id,source_id,url,final_url'),
    fetchAll(
      'ice_source_reports',
      'id,source_id,page_id,source_url,publication_status'
    ),
    fetchAll('ice_crawl_discoveries', 'id,url'),
  ]);
  return { sources, pages, reports, discoveries };
}

async function fetchAll(table, columns) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await store
      .from(table)
      .select(columns)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function fetchByIds(table, ids, columns = '*') {
  return fetchByColumn(table, 'id', ids, columns);
}

async function fetchByColumn(table, column, values, columns = '*') {
  if (values.length === 0) return [];
  const rows = [];
  for (let index = 0; index < values.length; index += DELETE_CHUNK_SIZE) {
    const chunk = values.slice(index, index + DELETE_CHUNK_SIZE);
    const { data, error } = await store.from(table).select(columns).in(column, chunk);
    if (error) throw new Error(`${table} backup: ${error.message}`);
    rows.push(...(data ?? []));
  }
  return rows;
}

async function fetchByPrefix(table, column, prefix, columns = '*') {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await store
      .from(table)
      .select(columns)
      .like(column, `${prefix}%`)
      .order(column, { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table} ${column} prefix ${prefix}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function readCache() {
  const { data, error } = await store
    .from('ice_rapid_feed_cache')
    .select('id,payload,generated_at,fetched_at')
    .eq('id', CACHE_ID)
    .maybeSingle();
  if (error) throw new Error(`ice_rapid_feed_cache: ${error.message}`);
  if (!data) return null;
  if (!data.payload || typeof data.payload !== 'object' || Array.isArray(data.payload)) {
    throw new Error('ice_rapid_feed_cache.payload is not a JSON object.');
  }
  return data;
}

async function readDataPoints() {
  const [retiredFamilies, feedCopy] = await Promise.all([
    Promise.all(
      RETIRED_OFFICIAL_COPY_PREFIXES.map((prefix) =>
        fetchByPrefix('data_points', 'key', prefix, 'key,value')
      )
    ),
    fetchByColumn('data_points', 'key', [...FEDERAL_FEED_COPY_KEYS], 'key,value'),
  ]);
  const feedCopyKeys = new Set(FEDERAL_FEED_COPY_KEYS);
  const byKey = new Map();
  for (const point of [...retiredFamilies.flat(), ...feedCopy]) {
    // The database query is already prefix-narrowed; the shared predicate is
    // the final check so a broadened filter cannot select an unrelated key.
    if (!feedCopyKeys.has(point.key) && !isRetiredFederalCopyKey(point.key)) continue;
    byKey.set(point.key, point);
  }
  return [...byKey.values()].sort((left, right) => left.key.localeCompare(right.key));
}

async function buildBackup(plan, cache, dataPoints, sourceStateBeforeQuiesce) {
  const sourceIds = plan.sources.map((source) => source.id);
  const pageIds = plan.pages.map((page) => page.id);
  const [sources, pages, reports, discoveries, frontier, imagesBySource, imagesByPage] =
    await Promise.all([
      fetchByIds('ice_crawl_sources', sourceIds),
      fetchByIds('ice_crawl_pages', pageIds),
      fetchByIds(
        'ice_source_reports',
        plan.reports.map((report) => report.id)
      ),
      fetchByIds(
        'ice_crawl_discoveries',
        plan.discoveries.map((discovery) => discovery.id)
      ),
      fetchByColumn('ice_crawl_frontier', 'source_id', sourceIds),
      fetchByColumn('ice_crawl_page_images', 'source_id', sourceIds),
      fetchByColumn('ice_crawl_page_images', 'page_id', pageIds),
    ]);
  const pageImages = [
    ...new Map(
      [...imagesBySource, ...imagesByPage].map((image) => [image.id, image])
    ).values(),
  ];

  return {
    version: 2,
    createdAt: new Date().toISOString(),
    projectRef,
    policy: 'Federal newsroom sources: ice.gov, dhs.gov, justice.gov, cbp.gov',
    contains: 'Full database rows in the deletion closure; evidence bytes remain in ice-evidence.',
    counts: {
      sources: sources.length,
      pages: pages.length,
      reports: reports.length,
      discoveries: discoveries.length,
      frontier: frontier.length,
      pageImages: pageImages.length,
    },
    sources,
    sourceStateBeforeQuiesce,
    pages,
    reports,
    discoveries,
    frontier,
    pageImages,
    rapidCache: cache,
    dataPoints,
  };
}

function printPlan(plan, cache, dataPoints) {
  console.log('Federal ICE cleanup — read-only plan');
  console.log(`Target: https://${projectRef}.supabase.co`);
  console.log(
    `Selected: ${plan.sources.length} sources, ${plan.pages.length} pages, ` +
      `${plan.reports.length} reports, ${plan.discoveries.length} discoveries`
  );
  if (plan.sources.length > 0) {
    console.log('\nPublisher lanes to delete:');
    for (const source of plan.sources) {
      console.log(`  - ${source.label} <${source.url}>`);
    }
  }
  if (plan.preservedFederalSources.length > 0) {
    console.log('\nPreserved federal-URL sentinel(s) (discovery infrastructure, no published output):');
    for (const source of plan.preservedFederalSources) {
      console.log(`  - ${source.label} <${source.url}>`);
    }
  }
  const statuses = new Map();
  for (const report of plan.reports) {
    statuses.set(report.publication_status, (statuses.get(report.publication_status) ?? 0) + 1);
  }
  if (statuses.size > 0) {
    console.log(
      `\nReport statuses: ${[...statuses].map(([status, count]) => `${status}=${count}`).join(', ')}`
    );
  }
  console.log(
    `\nRapid cache: ${
      cache
        ? rapidPayloadHasFederalLane(cache.payload)
          ? 'federal lane present'
          : 'already clean'
        : 'no row'
    }`
  );
  const copyChanges = dataPoints
    .filter(
      (point) =>
        isRetiredFederalCopyKey(point.key) ||
        scrubFederalFeedCopy(point.key, point.value) !== point.value
    )
    .map((point) => point.key);
  console.log(
    `Feed copy: ${dataPoints.length === 0 ? 'no rows' : copyChanges.join(', ') || 'already clean'}`
  );
}

async function waitForStablePlan() {
  let previous = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await sleep(1_000);
    const input = await loadCleanupInput();
    const plan = planFederalIceCleanup(input);
    const signature = ['sources', 'pages', 'reports', 'discoveries']
      .map((key) => plan[key].map((row) => row.id).sort().join(','))
      .join('|');
    if (signature === previous) return { input, plan };
    previous = signature;
  }
  throw new Error('federal cleanup selection did not settle after quiescing the sources');
}

async function setSourcesEnabled(ids, enabled) {
  if (ids.length === 0) return;
  const { error } = await store.from('ice_crawl_sources').update({ enabled }).in('id', ids);
  if (error) throw new Error(`source quiesce: ${error.message}`);
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function deleteIds(table, ids) {
  if (ids.length === 0) {
    console.log(`No ${table} rows to delete.`);
    return;
  }
  for (let index = 0; index < ids.length; index += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(index, index + DELETE_CHUNK_SIZE);
    const { error } = await store.from(table).delete().in('id', chunk);
    if (error) throw new Error(`${table} delete: ${error.message}`);
  }
  console.log(`Deleted ${ids.length} ${table} row(s).`);
}

async function verifyClean(originalPlan, before) {
  const remaining = await loadCleanupInput();
  const plan = planFederalIceCleanup(remaining);
  const problems = [];

  if (plan.sources.length > 0) problems.push(`${plan.sources.length} federal publisher source(s)`);
  if (plan.pages.length > 0) problems.push(`${plan.pages.length} federal page(s)`);
  if (plan.reports.length > 0) problems.push(`${plan.reports.length} federal report(s)`);
  if (plan.discoveries.length > 0) {
    problems.push(`${plan.discoveries.length} federal discover(ies)`);
  }

  const remainingIds = {
    sources: new Set(remaining.sources.map((row) => row.id)),
    pages: new Set(remaining.pages.map((row) => row.id)),
    reports: new Set(remaining.reports.map((row) => row.id)),
    discoveries: new Set(remaining.discoveries.map((row) => row.id)),
  };
  for (const key of ['sources', 'pages', 'reports', 'discoveries']) {
    const selected = new Set(originalPlan[key].map((row) => row.id));
    const stillSelected = remaining[key].filter((row) => selected.has(row.id));
    if (stillSelected.length > 0) {
      problems.push(`${stillSelected.length} selected ${key} row(s) remain`);
    }
    const missing = before[key].filter((row) => !selected.has(row.id) && !remainingIds[key].has(row.id));
    if (missing.length > 0) {
      problems.push(`${missing.length} non-selected ${key} row(s) disappeared`);
    }
  }

  const cache = await readCache();
  if (cache) {
    const official = cache.payload.official;
    const releases = cache.payload.officialReleases;
    if (releases !== undefined && (!Array.isArray(releases) || releases.length !== 0)) {
      problems.push('rapid cache still has official releases');
    }
    if (
      official !== undefined &&
      (!official || typeof official !== 'object' || official.itemCount !== 0)
    ) {
      problems.push('rapid cache still has an official source');
    }
  }

  const dataPoints = await readDataPoints();
  for (const point of dataPoints) {
    if (isRetiredFederalCopyKey(point.key)) {
      problems.push(`retired data point ${point.key} still exists`);
    } else if (scrubFederalFeedCopy(point.key, point.value) !== point.value) {
      problems.push(`data point ${point.key} still advertises the federal lane`);
    }
  }

  console.log(
    `\nVerification: ${remaining.sources.length} source(s), ${remaining.pages.length} page(s), ` +
      `${remaining.reports.length} report(s), ${remaining.discoveries.length} discover(ies) remain.`
  );
  if (plan.preservedFederalSources.length > 0) {
    console.log(
      `Preserved sentinel(s): ${plan.preservedFederalSources
        .map((source) => source.label)
        .join(', ')}`
    );
  }

  if (problems.length > 0) {
    throw new Error(`post-cleanup verification failed: ${problems.join('; ')}`);
  }

  console.log(
    `Cleanup verified. Removed ${originalPlan.sources.length} source(s), ` +
      `${originalPlan.pages.length} page(s), ${originalPlan.reports.length} report(s), ` +
      `${originalPlan.discoveries.length} discover(ies); all ${before.reports.length - originalPlan.reports.length} ` +
      `non-selected report(s) from the pre-delete snapshot are still present.`
  );
}

function projectRefFromUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    const parts = host.split('.');
    if (parts.length < 3 || parts.at(-2) !== 'supabase' || parts.at(-1) !== 'co') return '';
    return parts[0] ?? '';
  } catch {
    return '';
  }
}

function flagValue(name) {
  const index = argv.indexOf(name);
  if (index >= 0) return argv[index + 1] ?? '';
  const prefix = `${name}=`;
  return argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length) ?? '';
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
