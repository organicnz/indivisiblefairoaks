/**
 * Civic data fetchers safe to call from Client Components.
 * Fetches directly through Edge API routes without exposing database clients to the browser.
 */
import { filterUpcomingEvents } from '@/lib/civic-events';
import { fetchWithTimeout } from '@/lib/service-fetch';
import { projectPublicDataPoints } from '../../../supabase/functions/_shared/ice-source-policy';
import type { CoalitionLinkRow, DataPointRow, FAQRow, PartnerRow } from './civic';

/**
 * The browser can reach the hosted edge function directly, bypassing the Next
 * API. Project its rows here too rather than trusting the response map, so a
 * stale edge deployment cannot put retired copy back into a client widget.
 */
function projectPublicResponse(json: unknown): {
  dataPoints: Record<string, string>;
  rows: DataPointRow[];
} {
  const rows = (json as { rows?: unknown } | null)?.rows;
  return projectPublicDataPoints(Array.isArray(rows) ? (rows as DataPointRow[]) : []);
}

export async function getTickerEvents(): Promise<
  { label: string; detail: string; href: string; badge: string }[]
> {
  try {
    const res = await fetchWithTimeout('/api/civic/events');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.events)) {
        return filterUpcomingEvents(
          json.events as {
            title: string;
            dateLabel: string;
            timeLabel: string;
            category: string;
            isoDateStart: string;
            isoDateEnd: string;
          }[]
        ).map((e) => ({
          label: e.title,
          detail: `${e.dateLabel} • ${e.timeLabel}`,
          href: '/events',
          badge: e.category,
        }));
      }
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error fetching ticker events via Edge API:', err);
    }
  }
  return [];
}

export async function getFaqs(): Promise<{ faqs: FAQRow[]; categories: string[] }> {
  try {
    const res = await fetchWithTimeout('/api/faqs');
    if (res.ok) {
      const json = await res.json();
      return {
        faqs: Array.isArray(json.faqs) ? json.faqs : [],
        categories: Array.isArray(json.categories) ? json.categories : [],
      };
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error fetching FAQs via Edge API:', err);
    }
  }
  return { faqs: [], categories: [] };
}

export async function getPartners(): Promise<PartnerRow[]> {
  try {
    const res = await fetchWithTimeout('/api/partners');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.partners)) {
        return json.partners;
      }
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error fetching partners via Edge API:', err);
    }
  }
  return [];
}

export async function getCoalitionLinks(): Promise<CoalitionLinkRow[]> {
  try {
    const res = await fetchWithTimeout('/api/coalition-links');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.links)) {
        return json.links;
      }
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error fetching coalition links via Edge API:', err);
    }
  }
  return [];
}

export async function getDataPoints(
  group?: string
): Promise<{ dataPoints: Record<string, string>; rows: DataPointRow[] }> {
  try {
    // In client browser, query the Supabase Edge Function directly if available
    const edgeBase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
    const edgeKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (typeof window !== 'undefined' && edgeBase && edgeKey) {
      try {
        const edgeUrl = new URL(`${edgeBase}/functions/v1/data-points`);
        if (group) edgeUrl.searchParams.set('group', group);

        const edgeRes = await fetchWithTimeout(
          edgeUrl.toString(),
          {
            headers: {
              apikey: edgeKey,
              Authorization: `Bearer ${edgeKey}`,
            },
          },
          5_000
        );

        if (edgeRes.ok) {
          const json = await edgeRes.json();
          if (json?.dataPoints) {
            return projectPublicResponse(json);
          }
        }
      } catch {
        // Fall back to Next.js API route
      }
    }

    const url = group ? `/api/data-points?group=${encodeURIComponent(group)}` : '/api/data-points';
    const res = await fetchWithTimeout(url);
    if (res.ok) {
      return projectPublicResponse(await res.json());
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Error fetching data points via Edge API:', err);
    }
  }
  return { dataPoints: {}, rows: [] };
}

export async function saveDataPoint(payload: {
  key: string;
  value: string;
  group_name?: string;
  label?: string;
}): Promise<{ success: boolean; dataPoint?: DataPointRow; error?: string }> {
  try {
    const res = await fetchWithTimeout('/api/data-points', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'Failed to save data point' };
    }
    return { success: true, dataPoint: json.dataPoint };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error saving data point',
    };
  }
}
