import { parseIceSourceReportFilters } from '@/lib/ice-source-report-search';

/** Decode and bound a CDN location header before it reaches a query or a label. */
export function cleanVisitorHeader(value: string | null): string {
  if (!value) return '';

  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // A malformed header should not fail the page or the map.
  }

  return decoded
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export type VisitorCdn = 'cloudflare-ip';

/**
 * Read a coarse location header.
 *
 * The app is served from the self-hosted host behind Cloudflare, which sets
 * `cf-*` headers. No other provider is trusted, and a client-supplied header
 * cannot select one: there is only one source.
 */
export function visitorCdnHeader(
  headers: Pick<Headers, 'get'>,
  cloudflareHeader: string
): string | null {
  return headers.get(cloudflareHeader);
}

/** Coarse edge location for public content personalization only. */
export function visitorReportPlace(headers: Pick<Headers, 'get'>) {
  const country = visitorCdnHeader(headers, 'cf-ipcountry')?.toUpperCase();
  if (country !== 'US' && country !== 'PR') return null;

  const state =
    country === 'PR' ? 'PR' : cleanVisitorHeader(visitorCdnHeader(headers, 'cf-region-code'));
  const city = cleanVisitorHeader(visitorCdnHeader(headers, 'cf-ipcity'));

  const filters = parseIceSourceReportFilters({ state, city });
  return filters.stateCode ? filters : null;
}
