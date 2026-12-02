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

/**
 * Select the same CDN for every coarse location header. Vercel's country
 * header is the discriminator; Cloudflare's managed transform supplies the
 * `cf-*` family together. Keeping the choice in one function stops the page
 * and `/api/geo` from mixing providers on a host that carries both.
 */
export function visitorCdnHeader(
  headers: Pick<Headers, 'get'>,
  vercelHeader: string,
  cloudflareHeader: string
): string | null {
  const useVercel = headers.get('x-vercel-ip-country') !== null;
  return headers.get(useVercel ? vercelHeader : cloudflareHeader);
}

/** The CDN whose headers supplied this request's coarse location. */
export function visitorCdnSource(headers: Pick<Headers, 'get'>): 'vercel-ip' | 'cloudflare-ip' {
  return headers.get('x-vercel-ip-country') !== null ? 'vercel-ip' : 'cloudflare-ip';
}

/** Coarse edge location for public content personalization only. */
export function visitorReportPlace(headers: Pick<Headers, 'get'>) {
  const country = visitorCdnHeader(headers, 'x-vercel-ip-country', 'cf-ipcountry')?.toUpperCase();
  if (country !== 'US' && country !== 'PR') return null;

  const state =
    country === 'PR'
      ? 'PR'
      : cleanVisitorHeader(
          visitorCdnHeader(headers, 'x-vercel-ip-country-region', 'cf-region-code')
        );
  const city = cleanVisitorHeader(visitorCdnHeader(headers, 'x-vercel-ip-city', 'cf-ipcity'));

  const filters = parseIceSourceReportFilters({ state, city });
  return filters.stateCode ? filters : null;
}
