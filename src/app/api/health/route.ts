import { connection, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import {
  activeProviderCooling,
  evaluateIceCrawlHealth,
  evaluateWatchdogHeartbeat,
  type IceCrawlHealthRow,
  type ProviderThrottleRow,
  type WatchdogHeartbeatRow,
} from '@/lib/ice-crawl-health';
import { supabaseServerUrl } from '@/lib/supabase-url';
import { createTtlCache } from '@/lib/ttl-cache';

/**
 * Read the crawl health view with the service key. The view is intentionally
 * not browser-readable: alert messages are operational state, not public data.
 *
 * A *missing key* is a configuration state and resolves to `null` — there is
 * nothing to retry. A **failed read throws** on purpose: the caller memoizes the
 * result, and a caught-and-returned `null` would be cached, pinning
 * `crawl.status: unknown` for the whole window on a single blip. The cache is
 * single-flight and does not store a rejection, so throwing is what makes the
 * next request retry.
 */
async function readCrawlHealth(): Promise<IceCrawlHealthRow | null> {
  const key = env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  const res = await fetch(`${supabaseServerUrl()}/rest/v1/ice_crawl_health?select=*`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`crawl health read failed: HTTP ${res.status}`);
  const rows = (await res.json()) as IceCrawlHealthRow[];
  return rows[0] ?? null;
}

/**
 * The crawl view is seven scalar subqueries over two append-only tables, and an
 * uptime monitor can poll this anchor far more often than the crawler it reports
 * on can change — the jobs run every five to fifteen minutes. Twenty seconds
 * keeps the answer fresh against that cadence while turning a monitor poll into
 * at most three view executions a minute. The database probe below is not
 * cached: availability is the part a monitor must see live.
 */
const readCrawlHealthCached = createTtlCache(readCrawlHealth, 20_000);

/**
 * Active per-provider cooldowns, read beside the view. The crawl view reports
 * the batch gate only: a fallback that keeps serving while the primary is out
 * of balance is not a degraded pipeline. This is where the blocked account
 * stays visible, so an empty provider balance does not become a placebo just
 * because the other provider is answering. A failed read is not a health
 * failure: the list is empty, and the watchdog still reports the gate.
 */
async function readProviderCooling(): Promise<ProviderThrottleRow[]> {
  const key = env.SUPABASE_SECRET_KEY;
  if (!key) return [];
  try {
    const until = encodeURIComponent(new Date().toISOString());
    const res = await fetch(
      `${supabaseServerUrl()}/rest/v1/ice_provider_cooldowns?select=provider,kind,until,failures&until=gt.${until}&order=until.asc`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return [];
    return (await res.json()) as ProviderThrottleRow[];
  } catch {
    return [];
  }
}

const readProviderCoolingCached = createTtlCache(readProviderCooling, 20_000);

/**
 * The watchdog's own last completed run. A missing row or an unconfigured key
 * is `null`, which the evaluator reports as stale; there is nothing to retry.
 * A **failed read throws**: the caller memoizes a resolved value, and caching a
 * `null` from a transient error would pin `watchdog.stale: true` for the whole
 * window. The cache does not store a rejection, so the next request retries.
 * This read never gates the database probe.
 */
async function readWatchdogHeartbeat(): Promise<WatchdogHeartbeatRow | null> {
  const key = env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  const res = await fetch(
    `${supabaseServerUrl()}/rest/v1/ice_watchdog_state?select=last_run_at&id=eq.watchdog`,
    {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    }
  );
  if (!res.ok) throw new Error(`watchdog heartbeat read failed: HTTP ${res.status}`);
  const rows = (await res.json()) as WatchdogHeartbeatRow[];
  return rows[0] ?? null;
}

const readWatchdogHeartbeatCached = createTtlCache(readWatchdogHeartbeat, 20_000);

/**
 * Uptime-monitor anchor. Always evaluated at request time (connection()
 * opts out of prerendering under Cache Components) so the response reflects
 * live conditions, not build-time state.
 */
export async function GET() {
  await connection();

  const startedAt = Date.now();
  // Start the crawl-health read alongside the database probe; neither gates
  // the other. Site availability (`status`) stays database-only, while a stale
  // scheduled crawl is reported as `crawl.status: "stale"` plus its alert.
  // `unknown`, not a failed request: a crawl read that throws is reported as an
  // unknown crawl state, and the rejection is not memoized.
  const crawlHealthPromise = readCrawlHealthCached.get().catch(() => null);
  const providerCoolingPromise = readProviderCoolingCached.get().catch(() => []);
  const watchdogPromise = readWatchdogHeartbeatCached.get().catch(() => null);
  let db: 'up' | 'degraded' | 'down' = 'down';
  try {
    const res = await fetch(`${supabaseServerUrl()}/rest/v1/events?select=slug&limit=1`, {
      headers: {
        apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    db = res.ok ? 'up' : 'degraded';
  } catch {
    db = 'down';
  }

  const [crawlRow, providerCoolingRows, watchdogRow] = await Promise.all([
    crawlHealthPromise,
    providerCoolingPromise,
    watchdogPromise,
  ]);
  const crawlHealth = evaluateIceCrawlHealth(crawlRow);
  const watchdog = evaluateWatchdogHeartbeat(watchdogRow);
  const latencyMs = Date.now() - startedAt;
  const status = db === 'up' ? 'ok' : 'degraded';

  return NextResponse.json(
    {
      status,
      checks: { database: db },
      latencyMs,
      timestamp: new Date().toISOString(),
      // Which artifact answered, in one request: the commit the image was
      // built from and when it built it, both inlined at build time. Checking
      // the live SHA used to mean the GitHub deployments API plus reading page
      // copy.
      deployment: {
        commit: env.DEPLOYMENT_COMMIT_SHA,
        builtAt: env.DEPLOYMENT_BUILT_AT,
      },
      // The last successful scheduled tick for each pipeline, from the same
      // view the watchdog reads. `unknown` means the view was unavailable, not
      // that the crawler is healthy.
      crawl: {
        status: crawlHealth.status,
        lastSuccessfulTickAt: crawlHealth.lastSuccessfulTickAt,
        sourceCrawl: crawlHealth.sourceCrawl,
        discovery: crawlHealth.discovery,
        alerts: crawlHealth.alerts,
        providers: {
          ...crawlHealth.providers,
          cooling: activeProviderCooling(providerCoolingRows),
        },
        checkedAt: crawlHealth.checkedAt,
      },
      // The verifier's own liveness, beside the pipeline it verifies. `stale`
      // means the watchdog has not completed a run inside the window, not that
      // the crawler is unhealthy.
      watchdog,
    },
    {
      status: status === 'ok' ? 200 : 503,
      headers: {
        // Monitors and proxies must see the live check, never a cached
        // 200 from a previous isolate.
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
}
