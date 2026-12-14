import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import {
  canonicalizeDiscoveryUrl,
  dedupeDiscoveryCandidates,
  discoveryStoryKey,
} from '@/lib/ice-crawl-discovery';
import {
  type IceCrawlTickSourceResult,
  type IceCrawlTickStatus,
  type IceCrawlTickSummary,
  summarizeIceCrawlTick,
} from '@/lib/ice-crawl-health';
import {
  ICE_DISCOVERY_MAX_ATTEMPTS,
  ICE_DISCOVERY_MAX_REQUEUES,
  ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS,
  type IceCrawlDiscovery,
  type IceCrawlDiscoveryStatus,
  type IceCrawlDiscoveryTriageConfidence,
  type IceCrawlDiscoveryTriageRelevance,
  type IceCrawlSource,
  type IceCrawlSourceStatus,
  type IceSourceExtractionMethod,
  type IceSourceReport,
  type IceSourceReportKind,
} from '@/lib/ice-crawl-types';
import type { IceSourceReportPublicationStatus } from '@/lib/ice-discovery-publication';
import {
  type IceSourceReportFilters,
  normalizeIceSourceReportQuery,
} from '@/lib/ice-source-report-search';
import { supabaseServerUrl } from '@/lib/supabase-url';
import {
  FEDERAL_NEWSROOM_URL_REGEX,
  FEDERAL_SOURCE_BLOCK_MESSAGE,
  isFederalNewsroomUrl,
} from '../../supabase/functions/_shared/ice-source-policy';

export type IceCrawlPageRow = {
  id: string;
  source_id: string;
  url: string;
  final_url: string | null;
  http_status: number | null;
  content_type: string | null;
  content_hash: string | null;
  title: string | null;
  text_content: string | null;
  error: string | null;
  extraction_method: IceSourceExtractionMethod | null;
  report_count: number;
  fetched_at: string;
  created_at: string;
};

export type IceCrawlPageInput = {
  url: string;
  final_url?: string | null;
  http_status?: number | null;
  content_type?: string | null;
  content_hash?: string | null;
  title?: string | null;
  text_content?: string | null;
  error?: string | null;
  extraction_method?: IceSourceExtractionMethod | null;
  report_count?: number;
  fetched_at?: string;
};

export type IceCityPoint = {
  city: string;
  state: string;
  stateCode: string;
  lat: number;
  lng: number;
  count: number;
};

export type IceSourceReportLocationRow = {
  id: string;
  title: string;
  text_content: string;
  city: string | null;
  state_code: string | null;
};

export type IceSourceReportInput = {
  source_id: string;
  page_id: string | null;
  source_name: string;
  source_url: string;
  source_title: string | null;
  source_published_at: string | null;
  source_retrieved_at: string;
  title: string;
  text_content: string;
  city: string | null;
  state_code: string | null;
  kind: IceSourceReportKind;
  extraction_method: IceSourceExtractionMethod;
  dedupe_key: string;
  published_at?: string;
  publication_status?: IceSourceReportPublicationStatus;
  provenance?: 'crawl' | 'discovery';
  rights_status?: 'confirmed' | 'unconfirmed';
  summary?: string | null;
  discovery_id?: string | null;
  refined_text?: string | null;
  refined_at?: string | null;
};

export type IceCrawlDiscoveryTriageRow = {
  id: string;
  score: number;
  confidence: IceCrawlDiscoveryTriageConfidence;
  relevance: IceCrawlDiscoveryTriageRelevance;
  reason: string;
  model: string;
  duplicate_of: string | null;
};

export type IceCrawlDiscoveryOrder = 'oldest' | 'confidence';

type IceSourceReportRow = IceSourceReport & {
  page_id: string | null;
  source_id: string;
};

export type FederalProvenanceExclusions = {
  pageIds: ReadonlySet<string>;
  sourceIds: ReadonlySet<string>;
};

export type IceSourceReportPublicationSummary = {
  publicCount: number;
  scheduledCount: number;
  awaitingRightsCount: number;
  rightsConfirmedDraftCount: number;
};

export type IceSourceReportDraft = {
  id: string;
  title: string;
  source_name: string;
  source_url: string;
  rights_status: 'confirmed' | 'unconfirmed';
  publication_status: IceSourceReportPublicationStatus;
  published_at: string;
};

type IceCrawlDatabase = {
  public: {
    Tables: {
      ice_crawl_sources: {
        Row: IceCrawlSource;
        Insert: {
          id?: string;
          url: string;
          label: string;
          enabled?: boolean;
          max_pages?: number;
          rights_confirmed_at: string;
        };
        Update: Partial<
          Pick<
            IceCrawlSource,
            | 'enabled'
            | 'max_pages'
            | 'last_crawled_at'
            | 'last_status'
            | 'last_error'
            | 'last_page_count'
            | 'last_report_count'
          >
        >;
        Relationships: [];
      };
      ice_crawl_discoveries: {
        Row: IceCrawlDiscovery;
        Insert: {
          url: string;
          title: string;
          publisher?: string | null;
          published_at?: string | null;
          discovery_query: string;
          story_key?: string | null;
          status?: IceCrawlDiscoveryStatus;
          source_id?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
          last_attempt_at?: string | null;
        };
        Update: Partial<{
          status: IceCrawlDiscoveryStatus;
          source_id: string | null;
          reviewed_at: string | null;
          review_note: string | null;
          last_attempt_at: string | null;
          triage_score: number | null;
          triage_confidence: IceCrawlDiscoveryTriageConfidence | null;
          triage_relevance: IceCrawlDiscoveryTriageRelevance | null;
          triage_reason: string | null;
          triage_model: string | null;
          triaged_at: string | null;
          duplicate_of: string | null;
        }>;
        Relationships: [];
      };
      ice_crawl_pages: {
        Row: IceCrawlPageRow;
        Insert: IceCrawlPageInput & { source_id: string };
        Update: Partial<IceCrawlPageInput> & {
          source_id?: string;
          report_count?: number;
        };
        Relationships: [];
      };
      ice_source_reports: {
        Row: IceSourceReportRow;
        Insert: IceSourceReportInput;
        Update: Partial<IceSourceReportInput> & {
          refined_text?: string | null;
          refined_at?: string | null;
        };
        Relationships: [];
      };
      ice_heatmap_releases: {
        Row: { id: string; period_end: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ice_heatmap_cities: {
        Row: {
          release_id: string;
          city: string;
          state: string;
          state_code: string;
          lat: number;
          lng: number;
          arrest_count: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ice_crawl_frontier: {
        Row: { source_id: string; url: string; depth: number; queued_at: string };
        Insert: { source_id: string; url: string; depth?: number; queued_at?: string };
        Update: Partial<{ depth: number }>;
        Relationships: [];
      };
      ice_crawl_page_images: {
        Row: {
          id: string;
          source_id: string;
          page_id: string;
          image_url: string;
          storage_path: string;
          mime_type: 'image/webp';
          width: number | null;
          height: number | null;
          bytes: number | null;
          dedupe_key: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          source_id: string;
          page_id: string;
          image_url: string;
          storage_path: string;
          mime_type: 'image/webp';
          width?: number | null;
          height?: number | null;
          bytes?: number | null;
          dedupe_key: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      ice_crawl_ticks: {
        Row: {
          id: string;
          status: IceCrawlTickStatus;
          started_at: string;
          finished_at: string;
          duration_ms: number;
          sources: number;
          reports: number;
          errors: string[];
          created_at: string;
        };
        Insert: {
          status: IceCrawlTickStatus;
          started_at: string;
          finished_at?: string;
          duration_ms: number;
          sources?: number;
          reports?: number;
          errors?: string[];
        };
        Update: never;
        Relationships: [];
      };
      ice_operational_alerts: {
        Row: {
          id: string;
          fingerprint: string;
          kind: string;
          severity: 'warning' | 'critical';
          message: string;
          details: Record<string, unknown>;
          first_seen_at: string;
          last_seen_at: string;
          resolved_at: string | null;
        };
        Insert: {
          fingerprint: string;
          kind: string;
          severity: 'warning' | 'critical';
          message: string;
          details?: Record<string, unknown>;
          first_seen_at?: string;
          last_seen_at?: string;
          resolved_at?: string | null;
        };
        Update: Partial<{
          message: string;
          details: Record<string, unknown>;
          last_seen_at: string;
          resolved_at: string | null;
        }>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      insert_ice_crawl_discoveries: {
        Args: {
          p_rows: Array<{
            url: string;
            title: string;
            publisher: string | null;
            published_at: string | null;
            discovery_query: string;
            story_key: string;
          }>;
        };
        Returns: number;
      };
      apply_ice_discovery_triage: {
        Args: { p_rows: IceCrawlDiscoveryTriageRow[] };
        Returns: number;
      };
      record_ice_discovery_attempt: {
        Args: { p_id: string; p_note: string; p_max_attempts?: number };
        Returns: Array<{ status: string; attempt_count: number }>;
      };
      requeue_exhausted_ice_crawl_discoveries: {
        Args: { p_limit?: number; p_cooldown?: string; p_max_requeues?: number };
        Returns: Array<{ requeued: number; skipped: number }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type IceCrawlStore = SupabaseClient<IceCrawlDatabase>;

export { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';

export function getIceCrawlStore(): IceCrawlStore | null {
  const url = supabaseServerUrl();
  const key = env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;

  return createClient<IceCrawlDatabase>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function listIceCrawlSources(store: IceCrawlStore) {
  const { data, error } = await store
    .from('ice_crawl_sources')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(`crawl sources failed: ${error.message}`);
  return data ?? [];
}

export async function listIceCrawlDiscoveries(
  store: IceCrawlStore,
  status: IceCrawlDiscoveryStatus | IceCrawlDiscoveryStatus[] = 'pending',
  limit = 30,
  options: { offset?: number; order?: IceCrawlDiscoveryOrder } = {}
) {
  const pageSize = Math.min(Math.max(1, limit), 100);
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  let query = store
    .from('ice_crawl_discoveries')
    .select('*')
    // The review queue is every candidate a human can still act on: retryable
    // ones and those the automatic budget gave up on. Listing only `pending`
    // is what made an exhausted row impossible to report.
    .in('status', Array.isArray(status) ? status : [status])
    // A collapsed duplicate stays pending for audit, but the review queue is
    // the canonical row only. Otherwise one story consumes several review slots.
    .is('duplicate_of', null);

  query =
    options.order === 'confidence'
      ? query
          .order('triage_score', { ascending: false, nullsFirst: false })
          .order('discovered_at', { ascending: true })
      : query.order('discovered_at', { ascending: true }).order('id', { ascending: true });

  const { data, error } = await query.range(offset, offset + pageSize - 1);
  if (error) throw new Error(`crawl discoveries failed: ${error.message}`);
  return (data ?? []) as IceCrawlDiscovery[];
}

export async function countReviewableIceCrawlDiscoveries(store: IceCrawlStore) {
  const { count, error } = await store
    .from('ice_crawl_discoveries')
    .select('id', { count: 'exact', head: true })
    // Matches `listIceCrawlDiscoveries`'s default queue: both statuses a human
    // can still approve or reject.
    .in('status', ['pending', 'exhausted'])
    .is('duplicate_of', null);
  if (error) throw new Error(`crawl reviewable discovery count failed: ${error.message}`);
  return count ?? 0;
}

export async function countCollapsedIceCrawlDiscoveries(store: IceCrawlStore) {
  const { count, error } = await store
    .from('ice_crawl_discoveries')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
    .not('duplicate_of', 'is', null);
  if (error) throw new Error(`crawl collapsed discovery count failed: ${error.message}`);
  return count ?? 0;
}

export async function listTopConfidenceIceCrawlDiscoveries(store: IceCrawlStore, limit = 5) {
  const { data, error } = await store
    .from('ice_crawl_discoveries')
    .select('*')
    .eq('status', 'pending')
    .is('duplicate_of', null)
    .gte('triage_score', 80)
    .neq('triage_relevance', 'off_topic')
    .order('triage_score', { ascending: false, nullsFirst: false })
    .order('discovered_at', { ascending: true })
    .limit(Math.min(Math.max(1, limit), 20));
  if (error) throw new Error(`crawl top-confidence discoveries failed: ${error.message}`);
  return (data ?? []) as IceCrawlDiscovery[];
}

/**
 * Oldest-first triage input: untriaged rows first, then the oldest triaged row.
 * Re-running triage re-ranks the backlog without starving rows that were
 * already scored once.
 */
export async function listPendingIceCrawlDiscoveriesForTriage(store: IceCrawlStore, limit = 200) {
  const { data, error } = await store
    .from('ice_crawl_discoveries')
    .select('*')
    .eq('status', 'pending')
    .is('duplicate_of', null)
    .lt('attempt_count', ICE_DISCOVERY_MAX_ATTEMPTS)
    .order('triaged_at', { ascending: true, nullsFirst: true })
    .order('discovered_at', { ascending: true })
    .limit(Math.min(Math.max(1, limit), 200));
  if (error) throw new Error(`crawl triage discoveries failed: ${error.message}`);
  return (data ?? []) as IceCrawlDiscovery[];
}

export async function applyIceCrawlDiscoveryTriage(
  store: IceCrawlStore,
  rows: IceCrawlDiscoveryTriageRow[]
) {
  if (rows.length === 0) return 0;
  const { data, error } = await store.rpc('apply_ice_discovery_triage', { p_rows: rows });
  if (error) throw new Error(`crawl discovery triage write failed: ${error.message}`);
  return Number(data ?? 0);
}

export async function listPendingIceCrawlDiscoveries(store: IceCrawlStore, limit = 10) {
  const { data, error } = await store
    .from('ice_crawl_discoveries')
    .select('*')
    .eq('status', 'pending')
    .lt('attempt_count', ICE_DISCOVERY_MAX_ATTEMPTS)
    .order('last_attempt_at', { ascending: true, nullsFirst: true })
    .order('discovered_at', { ascending: true })
    .limit(Math.min(Math.max(1, limit), 100));
  if (error) throw new Error(`crawl pending discoveries failed: ${error.message}`);
  return (data ?? []) as IceCrawlDiscovery[];
}

export async function countPendingIceCrawlDiscoveries(store: IceCrawlStore) {
  const { count, error } = await store
    .from('ice_crawl_discoveries')
    .select('id', { count: 'exact', head: true })
    // Deliberately not filtered by `attempt_count`. The schema forbids a
    // pending row at the ceiling, so this is exactly `ice_scan_health`'s
    // `pending_discoveries`; if the invariant is ever broken the row is counted
    // here rather than silently dropped from the number operators read.
    .eq('status', 'pending');
  if (error) throw new Error(`crawl pending discovery count failed: ${error.message}`);
  return count ?? 0;
}

export async function countExhaustedIceCrawlDiscoveries(store: IceCrawlStore) {
  const { count, error } = await store
    .from('ice_crawl_discoveries')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'exhausted')
    .is('duplicate_of', null);
  if (error) throw new Error(`crawl exhausted discovery count failed: ${error.message}`);
  return count ?? 0;
}

export type IceCrawlDiscoveryAttempt = {
  outcome: 'retry' | 'exhausted';
  attemptCount: number;
};

export type IceCrawlDiscoveryRequeue = {
  requeued: number;
  skipped: number;
};

/**
 * Return overdue exhausted candidates to the retry queue, or skip them once
 * they have used every requeue cycle.
 *
 * `exhausted` used to be terminal: the row stayed reviewable but no automatic
 * path selected it again, so transient publisher failures accumulated there
 * forever behind a warning nothing could clear. The SQL function owns the
 * policy (cooldown, maximum cycles, terminal reason), and every caller — the
 * Edge intake, this intake and the watchdog — passes the same constants.
 *
 * A project that has not applied the requeue migration yet answers with an
 * RPC error; callers treat this as best-effort so a deploy that lands before
 * the migration does not fail the intake.
 */
export async function requeueExhaustedIceCrawlDiscoveries(
  store: IceCrawlStore,
  limit = 50
): Promise<IceCrawlDiscoveryRequeue> {
  const { data, error } = await store.rpc('requeue_exhausted_ice_crawl_discoveries', {
    p_limit: limit,
    p_cooldown: `${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours`,
    p_max_requeues: ICE_DISCOVERY_MAX_REQUEUES,
  });
  if (error) throw new Error(`crawl discovery requeue failed: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    requeued: Number(row?.requeued ?? 0),
    skipped: Number(row?.skipped ?? 0),
  };
}

/**
 * Spend one transient-fetch attempt. The SQL function owns the ceiling so the
 * Next intake and the edge scan cannot disagree, and it owns the transition
 * too: at the ceiling the row becomes `exhausted`, which keeps it in the review
 * queue with its last failure reason instead of parking it in `pending` where
 * no queue would select it again.
 *
 * Call this for a failure the candidate can fix by being fetched again. A fault
 * on our side of the boundary must rotate instead — see
 * `rotateIceCrawlDiscovery`.
 */
export async function recordIceCrawlDiscoveryAttempt(
  store: IceCrawlStore,
  id: string,
  note: string
): Promise<IceCrawlDiscoveryAttempt> {
  const { data, error } = await store.rpc('record_ice_discovery_attempt', {
    p_id: id,
    p_note: note,
    p_max_attempts: ICE_DISCOVERY_MAX_ATTEMPTS,
  });
  if (!error) {
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      // The function found no `pending` row: somebody already decided it, or it
      // is already exhausted. Nothing was spent, and reporting `retry` here
      // would claim a candidate is retryable when no queue will select it — the
      // exact shape this state machine exists to forbid.
      return { outcome: 'exhausted', attemptCount: 0 };
    }
    const attemptCount = Number(row.attempt_count ?? 0);
    return {
      // The function decides, so the edge scan and this path cannot disagree
      // about which attempt was the last one.
      outcome:
        row.status === 'exhausted' || attemptCount >= ICE_DISCOVERY_MAX_ATTEMPTS
          ? 'exhausted'
          : 'retry',
      attemptCount,
    };
  }

  // A project that has not applied the attempt RPC still gets the old
  // rotation behaviour: record the timestamp, leave the row pending.
  const fallback = await store
    .from('ice_crawl_discoveries')
    .update({
      review_note: note.slice(0, 500),
      reviewed_at: null,
      last_attempt_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'pending');
  if (fallback.error) throw new Error(`crawl discovery attempt failed: ${fallback.error.message}`);
  return { outcome: 'retry', attemptCount: 0 };
}

/**
 * Move a candidate behind the others without spending its budget.
 *
 * The intake calls this when the failure was ours, not the page's: the screen
 * never answered, or the run ran out of time. Setting `last_attempt_at` is what
 * the queue orders by, so the next run starts with candidates it has not already
 * tried. It is not a retry credit — the ceiling still applies to every genuine
 * candidate failure — and it is not a decision, so `reviewed_at` stays null and
 * the note says why nothing was decided.
 */
export async function rotateIceCrawlDiscovery(store: IceCrawlStore, id: string, note: string) {
  const { error } = await store
    .from('ice_crawl_discoveries')
    .update({
      review_note: note.slice(0, 500),
      reviewed_at: null,
      last_attempt_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw new Error(`crawl discovery rotation failed: ${error.message}`);
}

export async function getOrCreateDiscoverySource(store: IceCrawlStore): Promise<IceCrawlSource> {
  const { data, error } = await store
    .from('ice_crawl_sources')
    .select('*')
    .eq('url', DISCOVERY_SOURCE_URL)
    .maybeSingle();
  if (error) throw new Error(`discovery source read failed: ${error.message}`);
  if (data) return data as IceCrawlSource;

  const { data: inserted, error: insertError } = await store
    .from('ice_crawl_sources')
    .insert({
      url: DISCOVERY_SOURCE_URL,
      label: DISCOVERY_SOURCE_LABEL,
      enabled: false,
      max_pages: 1,
      rights_confirmed_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (insertError) throw new Error(`discovery source insert failed: ${insertError.message}`);
  return inserted as IceCrawlSource;
}

export async function getSourceReportByUrl(store: IceCrawlStore, sourceUrl: string) {
  const { data, error } = await store
    .from('ice_source_reports')
    .select('id')
    .eq('source_url', sourceUrl)
    .limit(1);
  if (error) throw new Error(`source report lookup failed: ${error.message}`);
  return data?.[0] ?? null;
}

export async function hasIceCrawlPageImage(store: IceCrawlStore, imageUrl: string) {
  const { data, error } = await store
    .from('ice_crawl_page_images')
    .select('id')
    .eq('image_url', imageUrl)
    .limit(1);
  if (error) throw new Error(`crawl image lookup failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function listUnconfirmedDiscoveryReports(store: IceCrawlStore, limit = 10) {
  const { data, error } = await store
    .from('ice_source_reports')
    .select('id, title, source_name, source_url, summary, publication_status, published_at')
    .eq('provenance', 'discovery')
    .eq('rights_status', 'unconfirmed')
    // The rights queue drains oldest-first too: a summary admitted last week
    // must not sit behind every newer auto-admission indefinitely.
    .order('published_at', { ascending: true })
    .limit(Math.min(Math.max(1, limit), 50));
  if (error) throw new Error(`unconfirmed discovery reports failed: ${error.message}`);
  return data ?? [];
}

export async function listRightsConfirmedDrafts(
  store: IceCrawlStore,
  limit = 10
): Promise<IceSourceReportDraft[]> {
  const { data, error } = await store
    .from('ice_source_reports')
    .select('id, title, source_name, source_url, rights_status, publication_status, published_at')
    .eq('rights_status', 'confirmed')
    .eq('publication_status', 'draft')
    .order('published_at', { ascending: true })
    .limit(Math.min(Math.max(1, limit), 50));
  if (error) throw new Error(`rights-confirmed drafts failed: ${error.message}`);
  return (data ?? []) as IceSourceReportDraft[];
}

export async function getSourceReportPublicationSummary(
  store: IceCrawlStore
): Promise<IceSourceReportPublicationSummary> {
  const now = new Date().toISOString();
  const [publicCount, scheduled, awaitingRights, rightsConfirmedDrafts] = await Promise.all([
    getPublishedSourceReportCount(store),
    store
      .from('ice_source_reports')
      .select('id', { count: 'exact', head: true })
      .eq('rights_status', 'confirmed')
      .eq('publication_status', 'published')
      .gt('published_at', now),
    store
      .from('ice_source_reports')
      .select('id', { count: 'exact', head: true })
      .eq('rights_status', 'unconfirmed'),
    store
      .from('ice_source_reports')
      .select('id', { count: 'exact', head: true })
      .eq('rights_status', 'confirmed')
      .eq('publication_status', 'draft'),
  ]);

  if (scheduled.error) throw new Error(`scheduled count failed: ${scheduled.error.message}`);
  if (awaitingRights.error) {
    throw new Error(`awaiting-rights count failed: ${awaitingRights.error.message}`);
  }
  if (rightsConfirmedDrafts.error) {
    throw new Error(`draft count failed: ${rightsConfirmedDrafts.error.message}`);
  }

  return {
    publicCount,
    scheduledCount: scheduled.count ?? 0,
    awaitingRightsCount: awaitingRights.count ?? 0,
    rightsConfirmedDraftCount: rightsConfirmedDrafts.count ?? 0,
  };
}

export async function getDiscoveryReportForPromotion(store: IceCrawlStore, id: string) {
  const { data, error } = await store
    .from('ice_source_reports')
    .select('id, title, source_url, summary')
    .eq('id', id)
    .eq('provenance', 'discovery')
    .eq('rights_status', 'unconfirmed')
    .maybeSingle();
  if (error) throw new Error(`discovery report promotion read failed: ${error.message}`);
  return data;
}

export async function promoteDiscoveryReport(
  store: IceCrawlStore,
  id: string,
  textContent: string,
  summary: string | null
) {
  // Keep the validated discovery digest as the public body. Clearing it while
  // flipping provenance to `crawl`/`html` made the promoted card headline-only:
  // the display gate deliberately refuses raw HTML without a stored digest.
  const digest = summary?.trim() || null;
  const query = store
    .from('ice_source_reports')
    .update({
      text_content: textContent.slice(0, 500_000),
      summary: null,
      refined_text: digest,
      refined_at: digest ? new Date().toISOString() : null,
      provenance: 'crawl',
      rights_status: 'confirmed',
      extraction_method: 'html',
    })
    .eq('id', id)
    .eq('provenance', 'discovery')
    .eq('rights_status', 'unconfirmed');
  const { data, error } = await excludeFederalSourceUrls(query).select('id');
  if (error) throw new Error(`discovery report promotion failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/**
 * Explicit human publication after rights confirmation. The update is guarded
 * by both `rights_status` and `publication_status`, so a draft can never be
 * published by a stale UI or by an unauthenticated caller that guesses an id.
 */
export async function publishSourceReport(store: IceCrawlStore, id: string) {
  const query = store
    .from('ice_source_reports')
    .update({
      publication_status: 'published',
      published_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('rights_status', 'confirmed')
    .eq('publication_status', 'draft');
  const { data, error } = await excludeFederalSourceUrls(query).select('id');
  if (error) throw new Error(`source report publication failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function getIceCrawlDiscovery(store: IceCrawlStore, id: string) {
  const { data, error } = await store
    .from('ice_crawl_discoveries')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`crawl discovery failed: ${error.message}`);
  return data as IceCrawlDiscovery | null;
}

export async function insertIceCrawlDiscoveries(
  store: IceCrawlStore,
  rows: Array<{
    url: string;
    title: string;
    publisher: string | null;
    published_at: string | null;
    discovery_query: string;
  }>
) {
  if (rows.length === 0) return 0;

  // Canonicalize and dedupe inside the store as well as in the discovery
  // providers. This protects the queue if a caller passes a batch assembled by
  // an older route, a retry, or two overlapping scans.
  const candidates = rows.flatMap((row) => {
    const url = canonicalizeDiscoveryUrl(row.url);
    const title = row.title.trim().slice(0, 300);
    // The migration rejects these rows and the providers filter them, but the
    // store must not seed a federal candidate while the app is deployed first.
    if (!url || !title || isFederalNewsroomUrl(url)) return [];

    const parsedPublishedAt = row.published_at ? Date.parse(row.published_at) : NaN;
    const publishedAt = Number.isNaN(parsedPublishedAt)
      ? null
      : new Date(parsedPublishedAt).toISOString();
    const publisher = row.publisher?.trim().slice(0, 120) || null;
    return [
      {
        url,
        title,
        publisher,
        published_at: publishedAt,
        discovery_query: row.discovery_query.trim().slice(0, 120) || 'discovery',
        story_key: discoveryStoryKey(title, publisher, publishedAt),
      },
    ];
  });
  const unique = dedupeDiscoveryCandidates(candidates).map((candidate) => ({
    ...candidate,
    story_key: discoveryStoryKey(candidate.title, candidate.publisher, candidate.published_at),
  }));
  if (unique.length === 0) return 0;

  let inserted = 0;
  for (let offset = 0; offset < unique.length; offset += 50) {
    const chunk = unique.slice(offset, offset + 50);
    // The SQL function uses `on conflict do nothing` without a target, so a
    // URL duplicate OR a story-key duplicate is ignored atomically.
    const { data, error } = await store.rpc('insert_ice_crawl_discoveries', {
      p_rows: chunk,
    });
    if (error) throw new Error(`crawl discovery insert failed: ${error.message}`);
    inserted += Number(data ?? 0);
  }
  return inserted;
}

export async function reviewIceCrawlDiscovery(
  store: IceCrawlStore,
  id: string,
  row: {
    status: Exclude<IceCrawlDiscoveryStatus, 'pending'>;
    source_id?: string | null;
    reviewed_at: string;
    review_note: string | null;
  }
) {
  const { data, error } = await store
    .from('ice_crawl_discoveries')
    .update(row)
    .eq('id', id)
    // Exhausted rows are still open for a human decision; that is the whole
    // point of the state. Only a row somebody already decided is locked.
    .in('status', ['pending', 'exhausted'])
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`crawl discovery review failed: ${error.message}`);
  return data as IceCrawlDiscovery | null;
}

export async function getIceCrawlSource(store: IceCrawlStore, id: string) {
  const { data, error } = await store
    .from('ice_crawl_sources')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`crawl source failed: ${error.message}`);
  return data;
}

export async function getIceCrawlSourceByUrl(store: IceCrawlStore, url: string) {
  const { data, error } = await store
    .from('ice_crawl_sources')
    .select('*')
    .eq('url', url)
    .maybeSingle();
  if (error) throw new Error(`crawl source lookup failed: ${error.message}`);
  return data;
}

export async function insertIceCrawlSource(
  store: IceCrawlStore,
  row: {
    url: string;
    label: string;
    max_pages: number;
    rights_confirmed_at: string;
  }
) {
  if (isFederalNewsroomUrl(row.url)) throw new Error(FEDERAL_SOURCE_BLOCK_MESSAGE);
  const url = canonicalizeDiscoveryUrl(row.url);
  if (!url) {
    throw new Error('crawl source URL is not a canonical public https URL.');
  }

  const { data, error } = await store
    .from('ice_crawl_sources')
    .insert({ ...row, url })
    .select('*')
    .single();
  if (error) {
    const wrapped = new Error(`crawl source insert failed: ${error.message}`) as Error & {
      code?: string;
    };
    wrapped.code = error.code;
    throw wrapped;
  }
  return data;
}

export async function updateIceCrawlSource(
  store: IceCrawlStore,
  id: string,
  row: {
    enabled?: boolean;
    max_pages?: number;
    last_crawled_at?: string;
    last_status?: IceCrawlSourceStatus;
    last_error?: string | null;
    last_page_count?: number;
    last_report_count?: number;
  }
) {
  // The migration constraint is the final gate, but an admin toggle must fail
  // with the policy message before the write reaches a project that has not
  // applied the migration yet. Updating crawl counters skips this read.
  if (row.enabled === true) {
    const source = await getIceCrawlSource(store, id);
    if (source && isFederalNewsroomUrl(source.url)) {
      throw new Error(FEDERAL_SOURCE_BLOCK_MESSAGE);
    }
  }

  const { data, error } = await store
    .from('ice_crawl_sources')
    .update(row)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(`crawl source update failed: ${error.message}`);
  return data;
}

const PAGE_WRITE_COLUMNS =
  'id, final_url, http_status, content_type, content_hash, title, error, extraction_method, report_count';

type IceCrawlPageSnapshot = Pick<
  IceCrawlPageRow,
  | 'id'
  | 'final_url'
  | 'http_status'
  | 'content_type'
  | 'content_hash'
  | 'title'
  | 'error'
  | 'extraction_method'
  | 'report_count'
>;

function changedPageFields(existing: IceCrawlPageSnapshot, page: IceCrawlPageInput) {
  const patch: Partial<IceCrawlPageInput> = {};
  if (page.final_url !== undefined && page.final_url !== existing.final_url) {
    patch.final_url = page.final_url;
  }
  if (page.http_status !== undefined && page.http_status !== existing.http_status) {
    patch.http_status = page.http_status;
  }
  if (page.content_type !== undefined && page.content_type !== existing.content_type) {
    patch.content_type = page.content_type;
  }
  if (page.title !== undefined && page.title !== existing.title) {
    patch.title = page.title;
  }
  if (page.error !== undefined && page.error !== existing.error) {
    patch.error = page.error;
  }
  if (
    page.extraction_method !== undefined &&
    page.extraction_method !== existing.extraction_method
  ) {
    patch.extraction_method = page.extraction_method;
  }
  if (page.report_count !== undefined && page.report_count !== existing.report_count) {
    patch.report_count = page.report_count;
  }
  return patch;
}

/**
 * Store a crawled page without rewriting an unchanged article.
 *
 * `ice_crawl_pages` was the largest recurring writer: a source that is walked
 * repeatedly re-sent the same title, body and metadata through an upsert, so
 * Postgres rewrote a row (and its large `text_content`) even when the page had
 * not changed. The unique `(source_id, url)` lookup makes the comparison a
 * single indexed read. A page whose content hash and metadata still match is
 * not written at all; a page whose text is unchanged but whose metadata moved
 * updates only the fields that moved.
 *
 * `fetched_at` is deliberately not part of the comparison or the partial
 * update. Nothing reads it to schedule a crawl — the source row and the run
 * ledger record that the tick happened — so advancing it on every sighting
 * would recreate the write this avoids.
 */
export async function upsertIceCrawlPage(
  store: IceCrawlStore,
  sourceId: string,
  page: IceCrawlPageInput
): Promise<{ id: string }> {
  const { data: existing, error: readError } = await store
    .from('ice_crawl_pages')
    .select(PAGE_WRITE_COLUMNS)
    .eq('source_id', sourceId)
    .eq('url', page.url)
    .maybeSingle();
  if (readError) throw new Error(`crawl page read failed: ${readError.message}`);

  if (existing) {
    const snapshot = existing as unknown as IceCrawlPageSnapshot;
    const contentUnchanged =
      typeof page.content_hash === 'string' &&
      page.content_hash.length > 0 &&
      page.content_hash === snapshot.content_hash;
    const hashChanged =
      typeof page.content_hash === 'string' &&
      page.content_hash.length > 0 &&
      page.content_hash !== snapshot.content_hash;
    const bodyPresent = page.text_content !== undefined && page.text_content !== null;
    // A feed page stores no body but still has metadata and a report count to
    // compare. A page moving from HTML to a feed clears its stored body once;
    // after that it compares like any other body-less mark.
    const clearsStoredBody = page.text_content === null && snapshot.content_hash !== null;
    // Without a hash, a mark without a body (blocked, fetch error) can still be
    // compared field-for-field. A page with a body and no hash cannot prove the
    // body is unchanged, so it takes the full upsert below.
    if (!hashChanged && (contentUnchanged || (!bodyPresent && !clearsStoredBody))) {
      const patch = changedPageFields(snapshot, page);
      if (Object.keys(patch).length === 0) return { id: snapshot.id };
      const { data: updated, error: updateError } = await store
        .from('ice_crawl_pages')
        .update(patch)
        .eq('id', snapshot.id)
        .select('id');
      if (updateError) throw new Error(`crawl page update failed: ${updateError.message}`);
      if (updated && updated.length > 0) return { id: snapshot.id };
      // The row vanished between the read and the update. Fall through to the
      // upsert so reports still get a valid page id.
    }
  }

  const { data, error } = await store
    .from('ice_crawl_pages')
    .upsert({ ...page, source_id: sourceId }, { onConflict: 'source_id,url' })
    .select('id')
    .single();
  if (error) throw new Error(`crawl page upsert failed: ${error.message}`);
  return { id: data.id };
}

export async function insertIceSourceReports(store: IceCrawlStore, rows: IceSourceReportInput[]) {
  // Fail closed before the migration trigger exists. Crawlers already filter
  // federal pages, but a stale caller or a retried batch must not write one.
  if (rows.some((row) => isFederalNewsroomUrl(row.source_url))) {
    throw new Error(FEDERAL_SOURCE_BLOCK_MESSAGE);
  }
  const unique = new Map<string, IceSourceReportInput>();
  for (const row of rows) {
    if (row.dedupe_key && !unique.has(row.dedupe_key)) unique.set(row.dedupe_key, row);
  }
  const uniqueRows = [...unique.values()];
  let inserted = 0;
  for (let offset = 0; offset < uniqueRows.length; offset += 50) {
    const chunk = uniqueRows.slice(offset, offset + 50);
    if (chunk.length === 0) continue;
    const { data, error } = await store
      .from('ice_source_reports')
      .upsert(chunk, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id');
    if (error) throw new Error(`source report insert failed: ${error.message}`);
    inserted += data?.length ?? 0;
  }
  return inserted;
}

/**
 * Load the persisted crawl queue for a source. Budgeted ticks resume here so a
 * source larger than one function-time budget is walked to its page limit over
 * several ticks instead of re-fetching its seed on every run.
 */
export async function listIceCrawlFrontier(
  store: IceCrawlStore,
  sourceId: string,
  limit = 400
): Promise<Array<{ url: string; depth: number }>> {
  const { data, error } = await store
    .from('ice_crawl_frontier')
    .select('url, depth')
    .eq('source_id', sourceId)
    .order('queued_at', { ascending: true })
    .limit(limit);
  if (error) throw new Error(`crawl frontier read failed: ${error.message}`);
  return data ?? [];
}

export async function saveIceCrawlFrontier(
  store: IceCrawlStore,
  sourceId: string,
  items: ReadonlyArray<{ url: string; depth: number }>
) {
  if (items.length === 0) return 0;
  const unique = new Map<string, { source_id: string; url: string; depth: number }>();
  for (const item of items) {
    if (!unique.has(item.url)) {
      unique.set(item.url, { source_id: sourceId, url: item.url, depth: item.depth });
    }
  }
  const rows = [...unique.values()];
  let saved = 0;
  for (let offset = 0; offset < rows.length; offset += 200) {
    const chunk = rows.slice(offset, offset + 200);
    const { error } = await store
      .from('ice_crawl_frontier')
      .upsert(chunk, { onConflict: 'source_id,url', ignoreDuplicates: true });
    if (error) throw new Error(`crawl frontier write failed: ${error.message}`);
    saved += chunk.length;
  }
  return saved;
}

export async function deleteIceCrawlFrontier(
  store: IceCrawlStore,
  sourceId: string,
  urls: readonly string[]
) {
  for (let offset = 0; offset < urls.length; offset += 200) {
    const chunk = urls.slice(offset, offset + 200);
    if (chunk.length === 0) continue;
    const { error } = await store
      .from('ice_crawl_frontier')
      .delete()
      .eq('source_id', sourceId)
      .in('url', chunk);
    if (error) throw new Error(`crawl frontier cleanup failed: ${error.message}`);
  }
}

export type IceCrawlPageImageInput = {
  source_id: string;
  page_id: string;
  image_url: string;
  storage_path: string;
  mime_type: 'image/webp';
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  dedupe_key: string;
};

export async function insertIceCrawlPageImages(
  store: IceCrawlStore,
  rows: readonly IceCrawlPageImageInput[]
) {
  if (rows.length === 0) return 0;
  const { data, error } = await store
    .from('ice_crawl_page_images')
    .upsert([...rows], { onConflict: 'dedupe_key', ignoreDuplicates: true })
    .select('id');
  if (error) throw new Error(`crawl image insert failed: ${error.message}`);
  return data?.length ?? 0;
}

function sourceReportSearchTerm(filters?: IceSourceReportFilters) {
  const query = normalizeIceSourceReportQuery(filters?.query);
  if (!query) return '';
  return query;
}

/**
 * Keep federal newsroom source URLs out of public reads even if this app is
 * deployed before the database migration. The migration still handles rows
 * whose federal URL is only on the fetched page or source relation.
 */
export function excludeFederalSourceUrls<
  Query extends { not: (column: string, operator: string, value: string) => Query },
>(query: Query): Query {
  return query.not('source_url', 'imatch', FEDERAL_NEWSROOM_URL_REGEX);
}

const PUBLIC_READ_PAGE_SIZE = 1000;
const PUBLIC_READ_HYDRATION_CHUNK = 100;

const federalProvenanceCache = new WeakMap<IceCrawlStore, Promise<FederalProvenanceExclusions>>();
const publishedReportIdCache = new WeakMap<IceCrawlStore, Map<string, Promise<string[]>>>();

/**
 * Federal provenance can live on the fetched page (its URL or redirect target)
 * or on the source relation, not only on `source_url`. Resolve those ids with
 * the same anchored regex the source-URL guard uses, then filter public report
 * rows by relation. This keeps the policy in one place and works before the
 * database migration has applied its own cleanup.
 *
 * The result is memoized per store instance. Callers in one request share the
 * same service-role client, so the page and source scans run once; a new
 * request gets a fresh store and a fresh view of the policy.
 */
export function getFederalProvenanceExclusions(
  store: IceCrawlStore
): Promise<FederalProvenanceExclusions> {
  const cached = federalProvenanceCache.get(store);
  if (cached) return cached;

  const pending = loadFederalProvenanceExclusions(store);
  federalProvenanceCache.set(store, pending);
  pending.catch(() => {
    if (federalProvenanceCache.get(store) === pending) {
      federalProvenanceCache.delete(store);
    }
  });
  return pending;
}

async function loadFederalProvenanceExclusions(
  store: IceCrawlStore
): Promise<FederalProvenanceExclusions> {
  const pageIds = new Set<string>();
  for (const column of ['url', 'final_url'] as const) {
    for (let from = 0; ; from += PUBLIC_READ_PAGE_SIZE) {
      const { data, error } = await store
        .from('ice_crawl_pages')
        .select('id')
        .filter(column, 'imatch', FEDERAL_NEWSROOM_URL_REGEX)
        .order('id', { ascending: true })
        .range(from, from + PUBLIC_READ_PAGE_SIZE - 1);
      if (error) throw new Error(`federal page lookup failed: ${error.message}`);

      const page = data ?? [];
      for (const row of page) pageIds.add(row.id);
      if (page.length < PUBLIC_READ_PAGE_SIZE) break;
    }
  }

  const sourceIds = new Set<string>();
  for (let from = 0; ; from += PUBLIC_READ_PAGE_SIZE) {
    const { data, error } = await store
      .from('ice_crawl_sources')
      .select('id')
      .filter('url', 'imatch', FEDERAL_NEWSROOM_URL_REGEX)
      .order('id', { ascending: true })
      .range(from, from + PUBLIC_READ_PAGE_SIZE - 1);
    if (error) throw new Error(`federal source lookup failed: ${error.message}`);

    const page = data ?? [];
    for (const row of page) sourceIds.add(row.id);
    if (page.length < PUBLIC_READ_PAGE_SIZE) break;
  }

  return { pageIds, sourceIds };
}

export function isFederalProvenanceRow(
  row: { page_id?: string | null; source_id?: string | null },
  exclusions: FederalProvenanceExclusions
): boolean {
  return Boolean(
    (row.page_id && exclusions.pageIds.has(row.page_id)) ||
      (row.source_id && exclusions.sourceIds.has(row.source_id))
  );
}

function sourceReportFilterCacheKey(filters?: IceSourceReportFilters): string {
  return JSON.stringify([
    filters?.kind ?? 'all',
    filters?.stateCode ?? '',
    filters?.city ?? '',
    sourceReportSearchTerm(filters),
  ]);
}

function listPublishedSourceReportIds(
  store: IceCrawlStore,
  filters?: IceSourceReportFilters
): Promise<string[]> {
  let perStore = publishedReportIdCache.get(store);
  if (!perStore) {
    perStore = new Map();
    publishedReportIdCache.set(store, perStore);
  }

  const key = sourceReportFilterCacheKey(filters);
  const cached = perStore.get(key);
  if (cached) return cached;

  const pending = loadPublishedSourceReportIds(store, filters);
  perStore.set(key, pending);
  pending.catch(() => {
    if (perStore.get(key) === pending) perStore.delete(key);
  });
  return pending;
}

async function loadPublishedSourceReportIds(
  store: IceCrawlStore,
  filters?: IceSourceReportFilters
): Promise<string[]> {
  const exclusions = await getFederalProvenanceExclusions(store);
  const ids: string[] = [];
  const publishedBefore = new Date().toISOString();

  for (let from = 0; ; from += PUBLIC_READ_PAGE_SIZE) {
    let query = store
      .from('ice_source_reports')
      .select('id, page_id, source_id')
      .lte('published_at', publishedBefore)
      .eq('rights_status', 'confirmed')
      .eq('publication_status', 'published');
    query = excludeFederalSourceUrls(query);

    if (filters?.kind && filters.kind !== 'all') {
      query = query.eq('kind', filters.kind);
    }
    if (filters?.stateCode) {
      query = query.eq('state_code', filters.stateCode);
    }
    if (filters?.city) {
      query = query.ilike('city', filters.city);
    }

    const search = sourceReportSearchTerm(filters);
    if (search) {
      query = query.or(
        `title.ilike.%${search}%,text_content.ilike.%${search}%,source_name.ilike.%${search}%,city.ilike.%${search}%`
      );
    }

    const { data, error } = await query
      .order('published_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PUBLIC_READ_PAGE_SIZE - 1);
    if (error) throw new Error(`source report id lookup failed: ${error.message}`);

    const page = (data ?? []) as IceSourceReportRow[];
    for (const row of page) {
      if (!isFederalProvenanceRow(row, exclusions)) ids.push(row.id);
    }
    if (page.length < PUBLIC_READ_PAGE_SIZE) break;
  }

  return ids;
}

export async function listIceCityPoints(store: IceCrawlStore) {
  const { data: release, error: releaseError } = await store
    .from('ice_heatmap_releases')
    .select('id')
    .order('period_end', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (releaseError) throw new Error(`city release lookup failed: ${releaseError.message}`);
  if (!release) return [] as IceCityPoint[];

  const points: IceCityPoint[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await store
      .from('ice_heatmap_cities')
      .select('city, state, state_code, lat, lng, arrest_count')
      .eq('release_id', release.id)
      .order('state_code', { ascending: true })
      .order('city', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`city point lookup failed: ${error.message}`);

    const page = data ?? [];
    points.push(
      ...page.map((row) => ({
        city: row.city,
        state: row.state,
        stateCode: row.state_code,
        lat: row.lat,
        lng: row.lng,
        count: row.arrest_count,
      }))
    );
    if (page.length < 1000) break;
  }

  return points;
}

export async function listSourceReportsForLocationAudit(
  store: IceCrawlStore,
  limit = 1000,
  offset = 0
) {
  const from = Math.max(0, offset);
  const { data, error } = await store
    .from('ice_source_reports')
    .select('id, title, text_content, city, state_code')
    .order('id', { ascending: true })
    .range(from, from + Math.max(1, limit) - 1);
  if (error) throw new Error(`source location audit failed: ${error.message}`);
  return (data ?? []) as IceSourceReportLocationRow[];
}

export async function updateSourceReportLocations(
  store: IceCrawlStore,
  ids: string[],
  city: string | null,
  stateCode: string | null
) {
  const { data, error } = await store
    .from('ice_source_reports')
    .update({ city, state_code: stateCode })
    .in('id', ids)
    .select('id');
  if (error) throw new Error(`source location update failed: ${error.message}`);
  return data?.length ?? 0;
}

export async function getPublishedSourceReportCount(
  store: IceCrawlStore,
  filters?: IceSourceReportFilters
) {
  // The store uses the service-role key, so PostgREST does not apply the anon
  // RLS policy. `listPublishedSourceReportIds` repeats all three public gates,
  // excludes federal source URLs, and filters federal page/source provenance
  // before the count is taken.
  return (await listPublishedSourceReportIds(store, filters)).length;
}

function toPublicSourceReport(row: IceSourceReport): IceSourceReport {
  // Select `*` so the archive remains readable between an app deploy and the
  // reading-panel migration. The mapper keeps internal crawl fields out of the
  // public projection and turns absent new columns into nulls.
  return {
    id: row.id,
    source_name: row.source_name,
    source_url: row.source_url,
    source_title: row.source_title,
    source_published_at: row.source_published_at,
    source_retrieved_at: row.source_retrieved_at,
    title: row.title,
    text_content: row.text_content,
    refined_text: row.refined_text ?? null,
    refined_at: row.refined_at ?? null,
    city: row.city,
    state_code: row.state_code,
    kind: row.kind,
    extraction_method: row.extraction_method,
    published_at: row.published_at,
    publication_status: row.publication_status ?? 'published',
    provenance: row.provenance ?? 'crawl',
    rights_status: row.rights_status ?? 'confirmed',
    summary: row.summary ?? null,
    discovery_id: row.discovery_id ?? null,
  };
}

async function loadPublishedSourceReportsByIds(
  store: IceCrawlStore,
  ids: readonly string[]
): Promise<IceSourceReport[]> {
  if (ids.length === 0) return [];

  const exclusions = await getFederalProvenanceExclusions(store);
  const byId = new Map<string, IceSourceReportRow>();
  for (let offset = 0; offset < ids.length; offset += PUBLIC_READ_HYDRATION_CHUNK) {
    const chunk = ids.slice(offset, offset + PUBLIC_READ_HYDRATION_CHUNK);
    const query = store
      .from('ice_source_reports')
      .select('*')
      .in('id', chunk)
      .lte('published_at', new Date().toISOString())
      .eq('rights_status', 'confirmed')
      .eq('publication_status', 'published');
    const { data, error } = await excludeFederalSourceUrls(query);
    if (error) throw new Error(`source reports failed: ${error.message}`);

    for (const row of (data ?? []) as IceSourceReportRow[]) {
      if (!isFederalProvenanceRow(row, exclusions)) byId.set(row.id, row);
    }
  }

  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [toPublicSourceReport(row)] : [];
  });
}

export async function getPublishedSourceReports(
  store: IceCrawlStore,
  limit = 12,
  offset = 0,
  filters?: IceSourceReportFilters
) {
  const from = Math.max(0, offset);
  const to = from + Math.max(1, limit);
  const ids = await listPublishedSourceReportIds(store, filters);
  return loadPublishedSourceReportsByIds(store, ids.slice(from, to));
}

/**
 * Persist one scheduled crawl tick. The insert is the evidence the watchdog
 * reads, so a failed write must be visible to the caller; callers that already
 * completed a crawl should log it rather than discard the crawl result.
 */
export async function recordIceCrawlTick(
  store: IceCrawlStore,
  results: readonly IceCrawlTickSourceResult[],
  startedAt: number,
  finishedAt = Date.now()
): Promise<IceCrawlTickSummary> {
  const summary = summarizeIceCrawlTick(results);
  const { error } = await store.from('ice_crawl_ticks').insert({
    status: summary.status,
    started_at: new Date(startedAt).toISOString(),
    finished_at: new Date(finishedAt).toISOString(),
    duration_ms: Math.max(0, Math.round(finishedAt - startedAt)),
    sources: summary.sources,
    reports: summary.reports,
    errors: summary.errors,
  });
  if (error) throw new Error(`crawl tick write failed: ${error.message}`);

  // Recovery should clear the stale alert immediately instead of waiting for
  // the next watchdog run. Any tick proves the scheduled call reached the
  // route, so the dispatch alert clears even when the crawl itself failed; the
  // stale-success alert clears only when the crawl actually ran and finished.
  // A resolve failure is not worth failing the crawl; the watchdog retries.
  const alertFingerprints =
    summary.status === 'ok' || summary.status === 'degraded'
      ? ['stale-source-crawl', 'crawl-dispatch-failed']
      : ['crawl-dispatch-failed'];
  try {
    await resolveIceOperationalAlerts(store, alertFingerprints);
  } catch (resolveError) {
    console.error(
      JSON.stringify({
        event: 'ice_crawl_alert_resolve_failed',
        error: resolveError instanceof Error ? resolveError.message : String(resolveError),
      })
    );
  }

  return summary;
}

/**
 * Record a route-level failure that happened before a source rotation produced
 * any per-source results (for example the source list read failed). Without
 * this row the only evidence is a 503 response, and pg_cron still reports the
 * HTTP enqueue as successful, so the watchdog cannot tell a failed crawl from
 * a scheduler that never called the route.
 */
export async function recordIceCrawlFailure(
  store: IceCrawlStore,
  message: string,
  startedAt: number,
  finishedAt = Date.now()
): Promise<IceCrawlTickSummary> {
  const summary: IceCrawlTickSummary = {
    status: 'failed',
    sources: 0,
    reports: 0,
    errors: [message.slice(0, 300)],
  };
  const { error } = await store.from('ice_crawl_ticks').insert({
    status: summary.status,
    started_at: new Date(startedAt).toISOString(),
    finished_at: new Date(finishedAt).toISOString(),
    duration_ms: Math.max(0, Math.round(finishedAt - startedAt)),
    sources: summary.sources,
    reports: summary.reports,
    errors: summary.errors,
  });
  if (error) throw new Error(`crawl failure tick write failed: ${error.message}`);

  // The route was reached; only the dispatch alert is disproved by this row.
  try {
    await resolveIceOperationalAlerts(store, ['crawl-dispatch-failed']);
  } catch (resolveError) {
    console.error(
      JSON.stringify({
        event: 'ice_crawl_alert_resolve_failed',
        error: resolveError instanceof Error ? resolveError.message : String(resolveError),
      })
    );
  }
  return summary;
}

export async function resolveIceOperationalAlerts(
  store: IceCrawlStore,
  fingerprints: readonly string[]
): Promise<void> {
  if (fingerprints.length === 0) return;
  const { error } = await store
    .from('ice_operational_alerts')
    .update({ resolved_at: new Date().toISOString() })
    .in('fingerprint', [...fingerprints])
    .is('resolved_at', null);
  if (error) throw new Error(`operational alert resolve failed: ${error.message}`);
}
