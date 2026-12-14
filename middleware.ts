import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME } from '@/lib/auth-cookie-name';
import { createContentRedirectLookup } from '@/lib/content-redirect-cache';
import {
  contentRedirectSlug,
  fetchContentRedirect,
  redirectDestinationFor,
} from '@/lib/content-redirects';
import { getSafeNextPath } from '@/lib/safe-redirect';

/**
 * Routing middleware — the auth gate in front of /account, /admin, /login and
 * /auth/mfa.
 *
 * ## Why this file is still `middleware.ts` and not `proxy.ts`
 *
 * Next.js 16 deprecated the `middleware` file convention and renamed it to
 * `proxy`. The rename looks like housekeeping. It is not — **it moves this
 * code onto Node.js.**
 *
 * Measured on this repository, both ways, from the build output:
 *
 *   - `middleware.ts` compiles to the **Edge** runtime. The build manifest
 *     lists `server/edge/chunks/…` and the `edge-wrapper` template.
 *   - `proxy.ts` compiles to a **Node** bundle — `server/middleware.js`, a
 *     CommonJS entry — and Next.js's own version history says why: *"Middleware
 *     is deprecated and renamed to Proxy. **Proxy defaults to the Node.js
 *     runtime**."* The build also rejects `export const runtime` inside a
 *     proxy file: *"Proxy always runs on Node.js runtime."*
 *
 * So the file convention decides the runtime, and the current convention is
 * the one that keeps this project off Node.js:
 *
 *   | Surface | Runtime | Node.js? |
 *   |---|---|---|
 *   | Serverless functions — route handlers, ISR renders | Bun 1.4.x | no |
 *   | This middleware | Edge (V8) | no |
 *   | Build, type check, tests, scripts | Bun | no |
 *
 * The Edge runtime is not Bun either — it is V8 without the Node
 * compatibility layer, which is why `src/sentry.edge.config.ts` exists
 * separately from `src/instrumentation.ts`. But it is **not Node.js**, and the
 * project's rule is that no Node.js runtime may remain. Renaming this file
 * would be a silent, framework-level reintroduction of exactly the runtime
 * this project does not have.
 *
 * **Do not rename this file to `proxy.ts` without a runtime decision.** If
 * Next.js removes the `middleware` convention, the replacement is not a
 * rename — it is a choice between the Edge runtime and Node.js, and the
 * answer is not "Node.js" without a reason.
 *
 * ## The one public reason to run here: renamed CMS pages
 *
 * A renamed page must answer a real `308` on its old slug. The `[slug]` route
 * is PPR: its static shell is sent with a `200` before the streamed body runs,
 * so a `permanentRedirect` in the body cannot change the status. Measured on
 * this route, the body redirect returned `200` with the Not Found view. The
 * decision has to happen before the shell, which means here.
 *
 * The matcher therefore includes one-segment paths. The auth work stays behind
 * the same gate as before: a public path is resolved or passed through before
 * `getUser()` is called, so no cookie work and no auth round trip is added. The
 * blocking work for a public path is one PostgREST call, and only for a slug
 * that is not already a route, legacy path or copy region. Results — including
 * "no redirect" — are kept in a small per-instance cache for two seconds, which
 * bounds the cost of a warm instance while keeping an editor's rename visible
 * almost immediately, without a rebuild.
 *
 * ## Do not add `export const runtime` here
 *
 * Next.js accepts only `'edge'` and `'nodejs'` in a segment config. Adding it
 * would pin this to Node.js — and, unlike a build error, a runtime that
 * differs between environments fails at the first request rather than at the
 * build.
 */
const FIXTURE_SOURCE = 'e2e-renamed-page';
const FIXTURE_DESTINATION = 'e2e-renamed-destination';
const lookupRenamedPage = createContentRedirectLookup({
  read: (slug) =>
    fetchContentRedirect(slug, {
      url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
    }),
});

/**
 * The destination for a renamed page, or null when this is not an alias.
 *
 * The browser suite proves the middleware's real 308 without writing to the
 * shared content table. Its destination goes through the same policy as a real
 * answer, so a broken validator fails that spec rather than being skipped by a
 * hardcoded string.
 */
async function renamedPageDestination(slug: string): Promise<string | null> {
  if (process.env.NEXT_E2E_BUILD === 'true' && slug === FIXTURE_SOURCE) {
    return redirectDestinationFor(slug, FIXTURE_DESTINATION);
  }
  return lookupRenamedPage(slug);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isGated =
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/login' ||
    pathname === '/auth/mfa';

  if (!isGated) {
    const slug = contentRedirectSlug(pathname);
    if (slug) {
      const destination = await renamedPageDestination(slug);
      if (destination) {
        const target = new URL(`/${destination}`, request.url);
        // The old URL's query is often what made it useful (`?utm=…`,
        // `?page=2`). Dropping it changes the destination the reader asked for.
        target.search = request.nextUrl.search;
        return NextResponse.redirect(target, 308);
      }
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  // The middleware runs inside the web container, so it can use the same
  // container-network gateway as the server components. Falling back to the
  // public proxy keeps a local `next dev` working without data.env.
  const supabaseUrl = process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase environment variables for middleware');
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    // Must match the browser and Node server clients. Without this the
    // middleware derives `sb-<host>-auth-token`, misses the session cookie and
    // bounces a freshly signed-in admin from /admin back to /login forever.
    cookieOptions: {
      name: AUTH_COOKIE_NAME,
      path: '/',
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The *full* original URL, not just the path.
  //
  // `/account?tab=settings` used to be remembered as `/account`, so a volunteer
  // who was bounced to sign-in came back to their Orders tab instead of the
  // Settings tab they were trying to reach. `getSafeNextPath` re-validates it
  // (open-redirect guard) before anything downstream trusts it.
  const returnTo = getSafeNextPath(`${pathname}${request.nextUrl.search}`, pathname) ?? pathname;

  // Protect /account — redirect to /login?next=<original-url>
  if (pathname.startsWith('/account') && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', returnTo);
    return NextResponse.redirect(loginUrl);
  }

  // Protect /admin — redirect to /login?next=<original-url>
  if (pathname.startsWith('/admin') && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', returnTo);
    return NextResponse.redirect(loginUrl);
  }

  // `/auth/mfa` needs no session to *render*, but an unauthenticated visitor has
  // no factor to answer with, and its client-side gate would push them to
  // /login, which middleware immediately bounces back here. One hop, no loop.
  if (pathname.startsWith('/auth/mfa') && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', returnTo);
    return NextResponse.redirect(loginUrl);
  }

  // Already logged in — honour ?next= or fall back to /account
  if (pathname.startsWith('/login') && user) {
    return NextResponse.redirect(
      new URL(
        getSafeNextPath(request.nextUrl.searchParams.get('next'), '/account') ?? '/account',
        request.url
      )
    );
  }

  return response;
}

export const config = {
  // Auth runs only on the paths it gates. `/account`, `/admin`, `/login` and
  // `/auth/mfa` skip the public alias lookup in code and go straight to the
  // session check; every other one-segment path may be a renamed CMS page.
  // Multi-segment paths and `_next` are not matched: a CMS page is one segment.
  // A one-segment asset can match; `contentRedirectSlug` rejects a dot and a
  // non-slug shape before any database call.
  //
  // Session refresh on general navigation is handled client-side by
  // supabase-js autoRefreshToken; middleware re-syncs on gated surfaces.
  //
  // `/auth/mfa` was added for the bounce above, not for session refresh: the
  // challenge is the one step-up surface, and leaving it ungated meant a stale
  // AAL claim there survived until the *next* protected page load threw it out.
  matcher: ['/account/:path*', '/admin/:path*', '/login', '/auth/mfa', '/:slug'],
};
