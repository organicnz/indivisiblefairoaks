import type { SupabaseClient } from '@supabase/supabase-js';
import { cacheLife, cacheTag } from 'next/cache';
import type { CivicEvent } from '@/components/ui/InteractiveEventsCalendar';
// Issue #149: stamps must be Pacific wall time (interpreted downstream by
// `ctz=` / `TZID=`), never floating values the viewer's clock reinterprets.
import { instantToPacificBasic } from '@/lib/calendar-time';
import {
  type CardEvent,
  filterUpcomingEvents,
  getFallbackMeeting,
  selectUpcomingMeetingEvent,
} from '@/lib/civic-events';
import { isRetiredFederalCopyKey } from '@/lib/ice-federal-cleanup';
import { createPublicClient } from '@/lib/supabase-server';

// New civic tables predate the next `types:generate` run, so reads go through
// an untyped client and are narrowed to the row interfaces below.
function publicClient(): SupabaseClient {
  return createPublicClient() as unknown as SupabaseClient;
}

interface EventRow {
  slug: string;
  title: string;
  category: string;
  date_label: string;
  time_label: string;
  starts_at: string | null;
  ends_at: string | null;
  location_name: string;
  address: string;
  description: string;
  rsvp_url: string;
  highlight: boolean | null;
  sort_order: number;
}

export interface PartnerRow {
  slug: string;
  name: string;
  category: string;
  description: string;
  url: string;
  sort_order: number;
}

export interface CoalitionLinkRow {
  slug: string;
  name: string;
  category: string;
  url: string;
  description: string;
  badge: string | null;
  sort_order: number;
}

export interface NewsletterRow {
  slug: string;
  title: string;
  date_label: string;
  description: string;
  /** Plain-text full issue. Optional because cached/API rows predate it. */
  body?: string;
  /** Durable PDF copy, when the chapter has one. */
  pdf_url?: string | null;
  /** Durable external archive copy, when the chapter has one. */
  archive_url?: string | null;
  topics: string[];
  sort_order: number;
  published_at: string | null;
}

/**
 * Public newsletter visibility. The bulletin manager exposes `published_at`,
 * so a future timestamp is a scheduled bulletin and must not appear in the
 * archive yet. Legacy rows with NULL remain visible immediately.
 */
export function buildNewsletterVisibilityFilter(nowISO: string): string {
  return `published_at.is.null,published_at.lte.${nowISO}`;
}

/** Fill fields that may be absent while a deployment predates its migration. */
function normalizeNewsletterRow(row: NewsletterRow): NewsletterRow {
  return {
    ...row,
    body: typeof row.body === 'string' ? row.body : '',
    pdf_url: typeof row.pdf_url === 'string' && row.pdf_url.trim() ? row.pdf_url : null,
    archive_url:
      typeof row.archive_url === 'string' && row.archive_url.trim() ? row.archive_url : null,
    topics: Array.isArray(row.topics) ? row.topics : [],
  };
}

export interface FAQRow {
  id: number;
  slug: string;
  category: string;
  question: string;
  answer: string;
  sort_order: number;
}

export interface DataPointRow {
  key: string;
  value: string;
  group_name: string;
  label: string;
}

/**
 * Data points are the root layout's blocking read: every page waits for this
 * query before it can stream `<main>`. Supabase's client has no default request
 * deadline, so a slow or black-holed connection held the entire route open;
 * the CI browser suite saw 20-second navigations and missing landmarks while
 * the server was still waiting on Postgres. Fall back to the component copy
 * after this bound instead of failing the page. The value is cached for hours
 * on a successful read, so the normal path pays it once per revalidation.
 */
const DATA_POINTS_QUERY_TIMEOUT_MS = 5_000;

export async function getEvents(): Promise<CivicEvent[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('events');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('events')
      .select(
        'slug, title, category, date_label, time_label, starts_at, ends_at, location_name, address, description, rsvp_url, highlight, sort_order'
      )
      // Issue #153: a Mobilize event that was deleted, cancelled or has run out
      // of timeslots is hidden rather than deleted, so the row keeps its
      // history and a mistaken hide can be undone from the admin tab.
      .eq('is_hidden', false)
      .order('sort_order', { ascending: true })
      // Synced rows share sort_order = 100, so without this tiebreaker their
      // order would be whatever the planner returned.
      .order('starts_at', { ascending: true, nullsFirst: false });
    const rows = (data ?? []) as EventRow[];
    return rows.map((row) => ({
      id: row.slug,
      title: row.title,
      category: row.category as CivicEvent['category'],
      dateLabel: row.date_label,
      timeLabel: row.time_label,
      // Carried so the admin edit modal round-trips them (issue #153).
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      isoDateStart: instantToPacificBasic(row.starts_at),
      isoDateEnd: instantToPacificBasic(row.ends_at),
      locationName: row.location_name,
      address: row.address,
      description: row.description,
      rsvpUrl: row.rsvp_url,
      highlight: row.highlight ?? undefined,
      sortOrder: row.sort_order,
    }));
  } catch {
    return [];
  }
}

export interface UpcomingEventData {
  events: CivicEvent[];
  nextMeeting: CardEvent | undefined;
  fallbackMeeting: CardEvent | undefined;
}

/**
 * The public events list after applying the Pacific-time cutoff and choosing
 * the next chapter meeting. This is a cached read, deliberately: `new Date()`
 * cannot run in a prerender, and `/events` must remain an instant route. A
 * short cache life keeps the cutoff honest without making the whole page
 * blocking; tag invalidation from the admin editor still clears it immediately.
 */
export async function getUpcomingEventData(): Promise<UpcomingEventData> {
  'use cache';
  cacheLife('minutes');
  cacheTag('events');
  const now = new Date();
  const events = filterUpcomingEvents(await getEvents(), now);
  return {
    events,
    nextMeeting: selectUpcomingMeetingEvent(events, now),
    fallbackMeeting: getFallbackMeeting(now),
  };
}

export async function getPartners(): Promise<PartnerRow[]> {
  'use cache';
  // Migration-backed partner rows must not stay stale for hours after a
  // database-only change; admin edits still invalidate the tag immediately.
  cacheLife('minutes');
  cacheTag('partners');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('partners')
      .select('slug, name, category, description, url, sort_order')
      .order('sort_order', { ascending: true });
    return (data ?? []) as PartnerRow[];
  } catch {
    return [];
  }
}

export async function getCoalitionLinks(): Promise<CoalitionLinkRow[]> {
  'use cache';
  // Same freshness rule as partners: a migration or direct DB correction
  // should appear within minutes even when no admin request revalidates it.
  cacheLife('minutes');
  cacheTag('coalition-links');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('coalition_links')
      .select('slug, name, category, url, description, badge, sort_order')
      .order('sort_order', { ascending: true });
    return (data ?? []) as CoalitionLinkRow[];
  } catch {
    return [];
  }
}

export async function getNewsletters(): Promise<NewsletterRow[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('newsletters');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('newsletters')
      // `select('*')` keeps the public archive readable during the window where
      // the code is deployed before the reader-destination migration runs.
      .select('*')
      // The admin manager reads the full table; this public archive must hide
      // a bulletin whose publication timestamp is still in the future.
      .or(buildNewsletterVisibilityFilter(new Date().toISOString()))
      .order('sort_order', { ascending: true });
    const rows = (data ?? []) as NewsletterRow[];
    return rows.map(normalizeNewsletterRow);
  } catch {
    return [];
  }
}

/**
 * One public bulletin by slug. Future-dated rows are intentionally absent, so
 * the detail route can call `notFound()` without exposing a scheduled issue.
 */
export async function getNewsletterBySlug(slug: string): Promise<NewsletterRow | null> {
  'use cache';
  cacheLife('hours');
  cacheTag('newsletters');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('newsletters')
      .select('*')
      .eq('slug', slug)
      .or(buildNewsletterVisibilityFilter(new Date().toISOString()))
      .maybeSingle();
    return data ? normalizeNewsletterRow(data as NewsletterRow) : null;
  } catch {
    return null;
  }
}

export interface GalleryPhotoRow {
  id: number;
  slug: string;
  storage_path: string;
  alt: string;
  caption: string;
  location: string;
  category: string;
  sign_quote: string | null;
  date_label: string;
  photographer: string;
  is_hero: boolean;
  is_pair: boolean;
  sort_order: number;
}

export async function getGalleryPhotos(): Promise<GalleryPhotoRow[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('gallery');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('gallery_photos')
      .select(
        'id, slug, storage_path, alt, caption, location, category, sign_quote, date_label, photographer, is_hero, is_pair, sort_order'
      )
      .order('sort_order', { ascending: true });
    return (data ?? []) as GalleryPhotoRow[];
  } catch {
    return [];
  }
}

export async function getFaqs(): Promise<FAQRow[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('faqs');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('faqs')
      .select('id, slug, category, question, answer, sort_order')
      .order('sort_order', { ascending: true });
    return (data ?? []) as FAQRow[];
  } catch {
    return [];
  }
}

export async function getDataPoints(group?: string): Promise<Record<string, string>> {
  'use cache';
  cacheLife('hours');
  cacheTag('data-points');
  try {
    const supabase = publicClient();
    let query = supabase.from('data_points').select('key, value, group_name, label');
    if (group) {
      query = query.eq('group_name', group);
    }
    const { data } = await query.abortSignal(AbortSignal.timeout(DATA_POINTS_QUERY_TIMEOUT_MS));
    const rows = (data ?? []) as DataPointRow[];
    const map: Record<string, string> = {};
    for (const r of rows) {
      // Defense in depth: a stale cache entry or a database that has not run
      // the retire migration must never ship official-release copy again.
      if (isRetiredFederalCopyKey(r.key)) continue;
      map[r.key] = r.value;
    }
    return map;
  } catch {
    return {};
  }
}

export async function getDataPointsForKeys(
  keys: readonly string[]
): Promise<Record<string, string>> {
  'use cache';
  cacheLife('hours');
  cacheTag('data-points');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('data_points')
      .select('key, value')
      .in('key', [...keys].sort())
      .abortSignal(AbortSignal.timeout(DATA_POINTS_QUERY_TIMEOUT_MS));
    const map: Record<string, string> = {};
    for (const row of (data ?? []) as Pick<DataPointRow, 'key' | 'value'>[]) {
      if (isRetiredFederalCopyKey(row.key)) continue;
      map[row.key] = row.value;
    }
    return map;
  } catch {
    return {};
  }
}

export async function getDataPointsForGroups(
  groups: readonly string[]
): Promise<Record<string, string>> {
  'use cache';
  cacheLife('hours');
  cacheTag('data-points');
  try {
    const supabase = publicClient();
    const { data } = await supabase
      .from('data_points')
      .select('key, value')
      .in('group_name', [...groups].sort())
      .abortSignal(AbortSignal.timeout(DATA_POINTS_QUERY_TIMEOUT_MS));
    const map: Record<string, string> = {};
    for (const row of (data ?? []) as Pick<DataPointRow, 'key' | 'value'>[]) {
      if (isRetiredFederalCopyKey(row.key)) continue;
      map[row.key] = row.value;
    }
    return map;
  } catch {
    return {};
  }
}

export async function getDataPointRows(group?: string): Promise<DataPointRow[]> {
  'use cache';
  cacheLife('hours');
  cacheTag('data-points');
  try {
    const supabase = publicClient();
    let query = supabase.from('data_points').select('key, value, group_name, label');
    if (group) {
      query = query.eq('group_name', group);
    }
    const { data } = await query.abortSignal(AbortSignal.timeout(DATA_POINTS_QUERY_TIMEOUT_MS));
    return (data ?? []) as DataPointRow[];
  } catch {
    return [];
  }
}
