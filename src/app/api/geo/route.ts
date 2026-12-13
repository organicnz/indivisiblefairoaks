import { connection, NextResponse } from 'next/server';
import { isUsPoint } from '@/lib/geo/us-boundary';
import { cleanVisitorHeader, visitorCdnHeader } from '@/lib/geo/visitor-place';

type ApproximateGeoResponse =
  | {
      available: true;
      lat: number;
      lng: number;
      label: string;
      precision: 'approximate';
      source: 'cloudflare-ip';
    }
  | {
      available: false;
      reason: 'outside-us' | 'unavailable';
    };

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: ['cf-ipcity', 'cf-ipcountry', 'cf-region-code', 'cf-iplatitude', 'cf-iplongitude'].join(
    ', '
  ),
};

/**
 * Translate Cloudflare's coarse IP geolocation headers into a map starting point.
 *
 * This deliberately returns only a city/region label and an approximate
 * coordinate. It never returns the client IP, never reads a cookie, and never
 * stores the request. The client can use this when browser geolocation is
 * unavailable or permission is declined.
 */
export async function GET(request: Request) {
  await connection();

  const country = visitorCdnHeader(request.headers, 'cf-ipcountry')?.toUpperCase() ?? '';
  const rawLat = visitorCdnHeader(request.headers, 'cf-iplatitude');
  const rawLng = visitorCdnHeader(request.headers, 'cf-iplongitude');

  if (country && country !== 'US' && country !== 'PR') {
    return respond({ available: false, reason: 'outside-us' });
  }
  if (!rawLat || !rawLng) {
    return respond({ available: false, reason: 'unavailable' });
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isUsPoint(lat, lng)) {
    return respond({
      available: false,
      reason: 'unavailable',
    });
  }

  const city = cleanVisitorHeader(visitorCdnHeader(request.headers, 'cf-ipcity'));
  const region = cleanVisitorHeader(visitorCdnHeader(request.headers, 'cf-region-code'));
  const label = city && region ? `${city}, ${region}` : city || region || 'your area';

  return respond({
    available: true,
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
    label,
    precision: 'approximate',
    source: 'cloudflare-ip',
  });
}

function respond(body: ApproximateGeoResponse) {
  return NextResponse.json(body, {
    headers: NO_STORE_HEADERS,
    status: 200,
  });
}
