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

export type VisitorCdn = 'vercel-ip' | 'cloudflare-ip';

/**
 * Select the CDN from the deployment runtime, never from a request header.
 * Clients can send `x-vercel-ip-*` to any origin, so treating that header as
 * the provider discriminator would let a Cloudflare-hosted request forge a
 * Vercel location. Vercel sets `VERCEL=1`; this app's self-hosted Cloudflare
 * path does not.
 */
export function visitorCdnProvider(
  env: Record<string, string | undefined> = process.env
): VisitorCdn {
  return env.VERCEL === '1' ? 'vercel-ip' : 'cloudflare-ip';
}

/** Select the same CDN for every coarse location header on this request. */
export function visitorCdnHeader(
  headers: Pick<Headers, 'get'>,
  vercelHeader: string,
  cloudflareHeader: string,
  provider: VisitorCdn = visitorCdnProvider()
): string | null {
  return headers.get(provider === 'vercel-ip' ? vercelHeader : cloudflareHeader);
}

/** Coarse edge location for public content personalization only. */
export function visitorReportPlace(
  headers: Pick<Headers, 'get'>,
  provider: VisitorCdn = visitorCdnProvider()
) {
  const country = visitorCdnHeader(
    headers,
    'x-vercel-ip-country',
    'cf-ipcountry',
    provider
  )?.toUpperCase();
  if (country !== 'US' && country !== 'PR') return null;

  const state =
    country === 'PR'
      ? 'PR'
      : cleanVisitorHeader(
          visitorCdnHeader(headers, 'x-vercel-ip-country-region', 'cf-region-code', provider)
        );
  const city = cleanVisitorHeader(
    visitorCdnHeader(headers, 'x-vercel-ip-city', 'cf-ipcity', provider)
  );

  const filters = parseIceSourceReportFilters({ state, city });
  return filters.stateCode ? filters : null;
}
