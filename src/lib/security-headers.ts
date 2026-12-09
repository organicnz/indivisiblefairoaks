/**
 * The security headers, in one testable place.
 *
 * They used to be built inline in `next.config.ts`, which made the dev vs
 * production split reachable only by starting a server and reading a response.
 * A one-line change could therefore put `upgrade-insecure-requests` back into
 * the dev CSP (rewriting every asset to https on a plain-HTTP host, so the app
 * never hydrates) or leak `'unsafe-eval'` into production. The config now calls
 * this builder, and `security-headers.test.ts` pins both modes.
 */

export type SecurityHeaderOptions = {
  isDev: boolean;
  supabaseHost: string;
  sentryHost: string;
  posthogHost: string;
};

export type SecurityHeader = { key: string; value: string };

// Hosts that may serve first-party imagery. All three apex spellings are listed
// because CMS content migrated from Google Sites still references the bare apex
// while newer entries use the `www` and staging hosts — omitting one silently
// CSP-blocks those images in the browser.
export const FIRST_PARTY_HOSTS = [
  'indivisiblefairoaks.org',
  'www.indivisiblefairoaks.org',
  'test.indivisiblefairoaks.org',
];

/**
 * Content-Security-Policy allowlist: everything the storefront actually talks to.
 *
 * `'unsafe-inline'` on script-src is required because the static shell bakes
 * inline JSON-LD + framework bootstrap scripts, which cannot carry
 * per-request nonces. React and Turbopack's dev tooling reconstruct callstacks
 * with eval(), and the HMR socket is a ws:// connection to the dev server, so
 * those are added only in development.
 *
 * `upgrade-insecure-requests` is production-only. The dev server is plain
 * HTTP, and the directive makes the browser rewrite every asset URL to
 * `https://<host>:<port>`. That is correct behind the tunnel, but on a
 * plain-HTTP host the rewritten URLs fail with ERR_SSL_PROTOCOL_ERROR and the
 * app never hydrates. `localhost` and `127.0.0.1` are exempt as potentially
 * trustworthy origins; a wildcard bind address (`0.0.0.0`) and a LAN IP are
 * not.
 */
export function buildContentSecurityPolicy({
  isDev,
  supabaseHost,
  sentryHost,
  posthogHost,
}: SecurityHeaderOptions): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} ${posthogHost}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabaseHost ? `https://${supabaseHost}` : ''} https://*.tile.openstreetmap.org https://upload.wikimedia.org https://thumb.wikimedia.org https://images.unsplash.com https://sites.google.com https://*.googleusercontent.com https://i.ytimg.com ${FIRST_PARTY_HOSTS.map((host) => `https://${host}`).join(' ')} https://i0.wp.com https://i1.wp.com https://i2.wp.com`.replace(
      /\s+/g,
      ' '
    ),
    "font-src 'self' data:",
    // Media comes from Supabase Storage or the legacy S3 bucket. The former
    // bare `https:` wildcard let any CMS-entered video/audio URL load an
    // arbitrary origin; external media must be uploaded to one of these hosts.
    `media-src 'self' data: blob: ${supabaseHost ? `https://${supabaseHost}` : ''} https://*.supabase.co https://*.s3.amazonaws.com`.replace(
      /\s+/g,
      ' '
    ),
    // Sentry ingest is dynamically allowed when DSN is configured. Nominatim is
    // the submit-only geocoder for the ICE map; it receives the location query,
    // never report contents.
    `connect-src 'self' ${isDev ? 'ws: wss:' : ''} ${supabaseHost ? `https://${supabaseHost}` : ''} https://nominatim.openstreetmap.org ${sentryHost ? `https://${sentryHost}` : ''} ${posthogHost}`.replace(
      /\s+/g,
      ' '
    ),
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://secure.actblue.com https://www.mobilize.us",
    // Session replay is not enabled, so no `data:` worker is needed. `blob:`
    // remains for workers created from bundled scripts.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

export function buildSecurityHeaders(options: SecurityHeaderOptions): SecurityHeader[] {
  return [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(options) },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    // Isolate this origin's browsing-context group. External links open in new
    // tabs with rel="noopener" and there is no OAuth popup flow, so no
    // legitimate window.opener relationship is severed. The print window is
    // same-origin.
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(self), browsing-topics=()',
    },
  ];
}
