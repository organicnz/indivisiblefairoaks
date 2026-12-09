import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import { LEGACY_REDIRECTS } from './src/config/legacy-redirects';
import { stagingNoIndexRules } from './src/config/staging-guard';

// Supabase hostname is derived from the build-time env so a project restore
// or fork only needs a secret rotation — no code change.
const supabaseHost = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
})();

// Sentry ingest host derived from DSN env variable.
const sentryHost = (() => {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return '';
  try {
    return new URL(dsn).hostname;
  } catch {
    return '';
  }
})();

// PostHog event analytics (src/lib/posthog.ts). The SDK sends events to
// PostHog's ingestion host; optional PostHog extensions load from its CDN, and
// PostHog serves from subdomains that change over time — so the allowlist is
// the wildcard, not a pair of hosts that will be stale in a release or two. It
// is added only when a project token is configured, so a build without
// analytics keeps the tighter policy it had before.
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ? 'https://*.posthog.com' : '';

// Hosts that may serve first-party imagery. All three apex spellings are listed
// because CMS content migrated from Google Sites still references the bare apex
// while newer entries use the `www` and staging hosts — omitting one silently
// CSP-blocks those images in the browser.
const firstPartyHosts = [
  'indivisiblefairoaks.org',
  'www.indivisiblefairoaks.org',
  'test.indivisiblefairoaks.org',
];

// Content-Security-Policy allowlist: everything the storefront actually talks to.
// 'unsafe-inline' on script-src is required because the static shell bakes inline
// JSON-LD + framework bootstrap scripts, which cannot carry per-request nonces.
// React and Turbopack's dev tooling reconstruct callstacks with eval(), and
// the HMR socket is a ws:// connection to the dev server. A production policy
// in development therefore breaks hydration and Fast Refresh instead of
// protecting anything: the strict headers stay on for the served build.
const isDev = process.env.NODE_ENV !== 'production';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} ${posthogHost}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseHost ? `https://${supabaseHost}` : ''} https://*.tile.openstreetmap.org https://upload.wikimedia.org https://thumb.wikimedia.org https://images.unsplash.com https://sites.google.com https://*.googleusercontent.com https://i.ytimg.com ${firstPartyHosts.map((h) => `https://${h}`).join(' ')} https://i0.wp.com https://i1.wp.com https://i2.wp.com`.replace(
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
  // Only in production. The dev server is plain HTTP, and this directive makes
  // the browser rewrite every asset URL to https://<host>:<port>. That is
  // correct behind the tunnel, but on a plain-HTTP dev host the rewritten URLs
  // fail with ERR_SSL_PROTOCOL_ERROR and the app never hydrates. `localhost` and
  // `127.0.0.1` are exempt as potentially trustworthy origins; a wildcard bind
  // address (`0.0.0.0`) and a LAN IP are not, which is why opening the dev log's
  // Network URL produced a dead page.
  ...(process.env.NODE_ENV === 'production' ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // Isolate this origin's browsing-context group. External links open in new
  // tabs with rel="noopener" and there is no OAuth popup flow, so no legitimate
  // window.opener relationship is severed. The print window is same-origin.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(self), browsing-topics=()',
  },
];

// Keep crawlers out of surfaces that have nothing to index. Matchers use `:path*`
// so nested routes are covered — a bare `/admin` source only matches the exact
// segment, so `/admin/orders` and `/admin/products` were never actually tagged.
//
// Deliberately NOT disallowed in robots.txt: blocking a URL and noindexing it are
// mutually defeating (a blocked URL is never fetched, so its noindex is never read,
// and the URL is retained as a bare search result). These surfaces are marked
// noindex via the header below and a page-level `robots` directive, which is the
// combination that actually works.
const noIndexPaths = ['/login', '/search', '/account/:path*', '/admin/:path*', '/auth/:path*'];

const routeHeaders = [
  { source: '/(.*)', headers: securityHeaders },
  ...noIndexPaths.map((source) => ({
    source,
    headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
  })),
  // Host-conditional, not build-conditional. At the apex cutover the Production
  // build sets `IS_PRODUCTION_SITE` true for `test.indivisiblefairoaks.org` too,
  // because both hosts serve that one deployment. The request host is what keeps
  // staging out of the index. See `src/config/staging-guard.ts`.
  ...stagingNoIndexRules(),
];

// Legacy Google Sites URLs. The chapter's site ran on Google Sites before this app;
// those paths are still linked from newsletters, printed flyers and search results.
// Each maps to its real equivalent here as a 308 so link equity transfers instead of
// landing the visitor on one of six near-duplicate CMS pages. The map lives in
// `src/config/legacy-redirects.ts` so runtime code can consult the same list when
// enumerating CMS slugs — the two cannot drift.
const legacyRedirects = LEGACY_REDIRECTS.map(({ source, destination, permanent }) => ({
  source,
  destination,
  permanent,
}));

// Addresses the legacy commerce removal took away. They are listed rather than
// left to fall through: `/products`, `/cart`, `/wishlist`, `/shipping-returns`,
// and the Stripe return pages were top-level segments. A 308 redirect to the
// homepage preserves link equity and gracefully handles any lingering external links.
const removedCommerceRedirects = [
  { source: '/products', destination: '/', permanent: true },
  { source: '/products/:path*', destination: '/', permanent: true },
  { source: '/cart', destination: '/', permanent: true },
  { source: '/wishlist', destination: '/', permanent: true },
  { source: '/shipping-returns', destination: '/', permanent: true },
  { source: '/success', destination: '/', permanent: true },
  { source: '/cancel', destination: '/', permanent: true },
];

// True only for the throwaway bundle CI builds for the browser suite
// (see the comment on `nextConfig` below). Never true on Vercel.
const isE2EBuild = process.env.NEXT_E2E_BUILD === 'true';

const nextConfig: NextConfig = {
  cacheComponents: true,
  // React Compiler memoizes components at build time. The native Rust port runs
  // inside Turbopack instead of round-tripping every file through Babel, so the
  // optimization does not cost a second build pipeline. `all_errors` makes a
  // compiler error panic the build; Rules-of-React bailouts can still be skipped.
  // Measured effect and limits: benchmarks/react-compiler/.
  reactCompiler: { panicThreshold: 'all_errors' },
  // What `/api/health` reports as the running artifact. Both are computed when
  // this config is evaluated at build time and inlined into the server bundle,
  // so they describe the build that is serving rather than the process that
  // happens to answer the request. `VERCEL_GIT_COMMIT_SHA` is a Vercel system
  // variable; `GITHUB_SHA` covers the CI/e2e bundle. A local build says
  // `unknown`, which is the honest answer.
  env: {
    DEPLOYMENT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? 'unknown',
    DEPLOYMENT_BUILT_AT: new Date().toISOString(),
  },
  // Bundle the Sentry SDK instead of leaving it as a server external.
  //
  // The SDK externalizes itself when the build runs under Bun (see
  // `getServerExternalPackagesPatch` in @sentry/nextjs): Next resolves bundled
  // packages without the `bun` export condition, so the SDK asks Bun to resolve
  // its own entry at run time instead. On Vercel that external is emitted as
  // `externalRequire("@sentry/nextjs")`, which the file tracer cannot follow —
  // the package is left out of the function and every request fails with
  // "Failed to load external module @sentry/nextjs". The SDK skips the
  // externalization when the package is in `transpilePackages`, which is the
  // documented escape hatch for exactly this case.
  transpilePackages: ['@sentry/nextjs'],
  partialPrefetching: true,
  // The self-hosted Podman image opts into Next's standalone output with
  // NEXT_STANDALONE=1. Normal builds (Vercel, e2e, and `bun run start`) keep
  // the supported `next start` path, which Next rejects when `output` is set
  // globally to standalone.
  output: process.env.NEXT_STANDALONE === '1' ? 'standalone' : undefined,
  // Fingerprinting aid, and one less header on every cached response.
  poweredByHeader: false,
  // The e2e bundle is a throwaway test fixture, never deployed — and it is
  // built on a 1024 MiB runner where Next's own phases measured 8.4 min
  // (Sentry runAfterProductionCompile) and 54+ min without finishing
  // (the built-in TypeScript check) on 2026-10-08. CI gates types separately
  // (`tsrs` in the lint job, which build-e2e `needs`), and the
  // Sentry upload is already skipped without a token — so for e2e builds only:
  // skip the redundant type check, skip the Sentry wrapper entirely, and cap
  // build workers to fit the container (`experimental.cpus` is what
  // getNumberOfWorkers reads; the default otherwise follows host CPUs the
  // container does not have). Production builds (Vercel and local) keep all
  // three. See .github/workflows/ci.yml.
  compress: !isE2EBuild,
  staticPageGenerationTimeout: 180,
  typescript: {
    ignoreBuildErrors: isE2EBuild,
  },
  experimental: {
    turbopackRustReactCompiler: true,
    exposeTestingApiInProductionBuild: isE2EBuild,
    ...(isE2EBuild
      ? {
          // The e2e bundle is a throwaway fixture, not a deployment, and it is
          // built in a fresh 1 GiB CI container with no warm `.next/cache`.
          // A cold build measured 2.87 GiB peak RSS with Turbopack's persistent
          // build cache on; disabling only that cache measured 2.16 GiB and
          // cut the build to 12.5 s. Production builds keep the cache.
          // `experimental.cpus: 1` still serialises prerender.
          cpus: 1,
          turbopackFileSystemCacheForBuild: false,
        }
      : {}),
    // TypeScript through the CLI, not the JavaScript compiler API.
    //
    // TypeScript 7 is the native (Go) compiler, and it does not ship
    // `lib/typescript.js` — the JS API Next's default type-check path loads
    // is simply gone. That was the reason this project was pinned to
    // TypeScript 5.9: "Next.js 16.3 loads TypeScript via the JS compiler API,
    // which was removed in TS 7.0."
    //
    // Next.js 16.4 has the other half of the answer. `useTypeScriptCli` runs
    // the `tsc` **binary** instead of the API, and it resolves that binary
    // from the `typescript` package's `bin` metadata.
    //
    // **The `typescript` package here is a shim, not the npm one.** See
    // `tools/typescript-shim/`. It is a package named `typescript` whose
    // `tsc` binary is backed by `tsrs`, the Rust port of the TypeScript 7
    // compiler, so the build's type check and the `bun run typecheck` gate
    // are the same compiler. The npm `typescript` package — a Go binary, and
    // never Node.js — is no longer in the dependency tree.
    //
    // This flag is `true` by default in Next 16.4, and it is set explicitly
    // anyway. It has to be: the shim has no `lib/typescript.js`, so the API
    // path would fail to find a compiler and the build would report a
    // missing dependency for a package that is present. A default that
    // silently flipped would break the build, and the failure would be a
    // dependency message rather than anything about type checking.
    //
    // The spawn is `process.execPath`, which under `bun --bun next build` is
    // the bun binary, so the CLI runs on Bun rather than needing a Node
    // runtime this project does not have.
    useTypeScriptCli: true,
    // Next.js 16.4's disk-cache garbage collector. Turbopack retains compiled
    // work for routes that no longer exist; this reclaims it, which matters on
    // a developer machine where `.next` is not a throwaway.
    turbopackGc: true,
    // Compile client-side dynamic imports only when the browser asks for them.
    // A page that lazily loads a heavy library — a chart, a PDF viewer — stops
    // paying for that library at build and at first paint.
    turbopackLazyDynamicImports: true,
  },
  async headers() {
    return routeHeaders;
  },
  async redirects() {
    return [...legacyRedirects, ...removedCommerceRedirects];
  },
  images: {
    // The e2e bundle is hermetic: remote gallery photos are served from the
    // local fixtures in public/images/gallery, because a slow Supabase Storage
    // response otherwise stalls every page load on the fleet. Production uses
    // Next's default loader and the real media. A custom loader disables the
    // built-in `/_next/image` endpoint, so the loader returns fixture paths
    // directly and the gallery fallback spec intercepts those.
    ...(isE2EBuild
      ? { loader: 'custom' as const, loaderFile: './src/lib/e2e-image-loader.ts' }
      : {}),
    // Cache transforms for 31 days — product photos rarely change, so repeat
    // views should never pay a second optimization. Cuts the transformations
    // quota burn dramatically (each unique width×image pair transforms once).
    minimumCacheTTL: 2678400,
    // Slim variant grids: fewer distinct widths = fewer cached transforms.
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    qualities: [75],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: supabaseHost,
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      // First-party media only. Previously a wide-open pattern on the bare apex
      // hostname with no pathname restriction, which let any path on the domain
      // be pulled through the image proxy.
      ...firstPartyHosts.flatMap((hostname) => [
        { protocol: 'https' as const, hostname, port: '', pathname: '/**' },
      ]),
      {
        protocol: 'https',
        hostname: 'i0.wp.com',
      },
      {
        protocol: 'https',
        hostname: 'i1.wp.com',
      },
      {
        protocol: 'https',
        hostname: 'i2.wp.com',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        port: '',
        pathname: '/wikipedia/**',
      },
      {
        protocol: 'https',
        hostname: 'thumb.wikimedia.org',
        port: '',
        pathname: '/wikipedia/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
    ],
  },
  turbopack: {
    // The e2e bundle swaps the source-report reader at module resolution,
    // before Turbopack can follow the production reader into the graph. The
    // production component has one static import and no build-time branch, so
    // the fixture (and its source map) cannot be emitted by a shipping build.
    ...(isE2EBuild
      ? {
          resolveAlias: {
            '@/lib/ice-source-report-reader': '@/lib/ice-source-report-e2e-fixture',
            '@/components/ice-alerts/web-reports/web-reports-query':
              '@/lib/ice-source-report-e2e-archive',
          },
        }
      : {}),
    rules: {
      '*.wgsl': {
        loaders: ['@vgpu/wgsl/loader-webpack'],
        as: '*.js',
      },
    },
    // The e2e release fixture is 853 KB of JSON that only the browser suite
    // reads. Alias it to a throwing stub in every other build so a deployed
    // server chunk never carries the payload; the query's e2e branch is false
    // there, so nothing reads the stub.
    ...(isE2EBuild
      ? {}
      : {
          resolveAlias: {
            '@/lib/queries/ice-heatmap-fixture': './src/lib/queries/ice-heatmap-fixture.stub.ts',
          },
        }),
  },
};

export default isE2EBuild
  ? nextConfig
  : withSentryConfig(nextConfig, {
      org: 'organicnz',
      project: 'indivisiblefairoaks-web',
      // Build-time source-map upload. The token is a CI/Vercel secret, never
      // inlined. E2e builds never reach this wrapper (see above), so a bundle
      // that is never deployed never uploads maps under the release its
      // production twin uses.
      authToken: process.env.SENTRY_AUTH_TOKEN,
      // Only print upload logs where someone reads CI output.
      silent: !process.env.CI,
      // Build-time instrumentation keeps `@sentry/server-runtime-injection`
      // external so its `Module.register()` hook can resolve from its real
      // node_modules location. Vercel's tracer does not include that external
      // either, so it would fail the same way the SDK itself did. Nothing in
      // this app relies on the instrumented database drivers; the runtime
      // hooks that remain are enough.
      buildTimeInstrumentation: false,
      // Readable stack traces for minified client code.
      widenClientFileUpload: true,
    });
