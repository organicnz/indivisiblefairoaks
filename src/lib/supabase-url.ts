import { env } from '@/lib/env';

/**
 * Server-side origin for the data plane.
 *
 * The browser must reach the services through the site's `/api/supabase`
 * proxy, because the services live on a private Podman network. Server code
 * runs inside that network, so it uses the gateway directly: a fetch to the
 * public origin would leave through Cloudflare and come back, and during a
 * build the public origin is still serving the previous image.
 *
 * Public asset URLs (storage objects, Open Graph images, emails) keep using
 * `NEXT_PUBLIC_SUPABASE_URL`; they are rendered for a browser, not fetched by
 * the server.
 */
export function supabaseServerUrl(): string {
  // The host sets SUPABASE_INTERNAL_URL; the validated env is the fallback so
  // a unit test can mock `@/lib/env` and still describe the server origin.
  const url = process.env.SUPABASE_INTERNAL_URL || env.NEXT_PUBLIC_SUPABASE_URL || '';
  return url.replace(/\/+$/, '');
}
