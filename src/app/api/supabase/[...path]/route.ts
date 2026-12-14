import type { NextRequest } from 'next/server';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/**
 * Same-origin proxy to the local data-plane gateway.
 *
 * The browser's Supabase client gets `NEXT_PUBLIC_SUPABASE_URL=
 * https://<site>/api/supabase`, so auth, REST and storage calls stay on the
 * site's origin and no second public hostname or DNS record is needed. The
 * gateway itself is only on the Podman network; the Next server is the one
 * component that can reach both.
 *
 * The path and query are forwarded unchanged, including `/auth/v1`,
 * `/rest/v1`, `/storage/v1` and `/functions/v1`. Headers (cookies, apikey,
 * Authorization, Range) pass through. Redirects are returned, not followed,
 * so GoTrue's auth redirects keep their Location.
 */
const TARGET = (env.SUPABASE_INTERNAL_URL ?? 'http://indivisible-gateway:8000').replace(/\/+$/, '');

async function forward(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  const { path = [] } = await context.params;
  const incoming = new URL(request.url);
  const target = new URL(`/${path.map(encodeURIComponent).join('/')}`, TARGET);
  target.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('connection');
  headers.delete('content-length');

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const body = await request.arrayBuffer();
    if (body.byteLength > 0) init.body = body;
  }

  const upstream = await fetch(target, init);
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export {
  forward as DELETE,
  forward as GET,
  forward as OPTIONS,
  forward as PATCH,
  forward as POST,
  forward as PUT,
};
