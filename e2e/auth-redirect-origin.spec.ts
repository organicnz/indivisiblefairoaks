import { expect, type Page, type Request, test } from '@playwright/test';
import { APP_URL } from './helpers/ports';

/**
 * The sign-in and reset emails must name the configured public site, never the
 * browser host when that host is a wildcard bind address.
 *
 * ## Why this navigates to `0.0.0.0`
 *
 * The obvious shape — load `/login` at `localhost`, then use an init script to
 * make `window.location.origin` return `http://0.0.0.0:<port>` — cannot work in
 * Chromium. Both `window.location` and `location.origin` are non-configurable:
 * `Object.defineProperty` throws even when called from `addInitScript`. So the
 * test does the stronger thing and loads the app at the real wildcard address.
 * The server binds all interfaces, and the explicit host assertion below
 * requires the page to really be a wildcard origin, so the test cannot
 * silently drift back to localhost.
 *
 * ## Why the document CSP is adjusted
 *
 * This is a production build served over plain HTTP. Its CSP carries
 * `upgrade-insecure-requests`, which makes the browser rewrite every asset to
 * `https://0.0.0.0:<port>`; those requests fail and the page never hydrates.
 * The directive has nothing to do with the redirect under test, so the document
 * response has only that directive removed. Every other CSP rule stays.
 *
 * ## Why this browser is launched with `--disable-web-security`
 *
 * Chromium classifies `0.0.0.0` as the public address space and the server it
 * reaches as loopback. Private Network Access then blocks the page's own CSS,
 * fonts and images because the page is not a secure context, so React never
 * hydrates. The flag is test-only and lets the page load; the assertion below
 * is about the auth redirect, not about browser network policy.
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? '';
const WILDCARD_URL = APP_URL.replace('//localhost:', '//0.0.0.0:');

const AUTH_CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
};

// Must be top-level: Playwright starts a fresh worker for a launch-option
// change, and a describe-scoped `use` would not apply to the browser it reuses.
test.use({ launchOptions: { args: ['--disable-web-security'] } });

/**
 * supabase-js sends the target in the query string, not the JSON body. Read
 * both so a future SDK change cannot make these assertions vacuous.
 */
function redirectTarget(request: Request): string | null {
  const url = new URL(request.url());
  let body: { redirect_to?: string } = {};
  try {
    body = request.postDataJSON() as { redirect_to?: string };
  } catch {
    // An empty or non-JSON body is not an error here; the query is primary.
  }
  return url.searchParams.get('redirect_to') ?? body.redirect_to ?? null;
}

async function openWildcardLogin(page: Page, path = '/login') {
  await page.route(`${WILDCARD_URL}/**`, async (route) => {
    if (route.request().resourceType() !== 'document') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const headers = { ...response.headers() };
    const csp = headers['content-security-policy'];
    if (csp) {
      headers['content-security-policy'] = csp.replace(/;\s*upgrade-insecure-requests\b/, '');
      // The body is already decoded by `fetch()`; the original length and
      // encoding describe the wire form, not this one.
      delete headers['content-length'];
      delete headers['content-encoding'];
    }
    await route.fulfill({ response, headers });
  });

  await page.goto(`${WILDCARD_URL}${path}`);
  expect(new URL(page.url()).hostname).toBe('0.0.0.0');
  await expect(page.locator('main')).toBeVisible();
}

if (!SITE_URL) throw new Error('NEXT_PUBLIC_SITE_URL is required for the redirect tests');

test.describe('sign-in redirect origin', () => {
  test('a wildcard page origin sends the callback to the configured site', async ({ page }) => {
    let redirectTo: string | null = null;
    await page.route('**/auth/v1/otp**', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: AUTH_CORS_HEADERS });
        return;
      }
      redirectTo = redirectTarget(route.request());
      await route.fulfill({
        status: 200,
        headers: AUTH_CORS_HEADERS,
        contentType: 'application/json',
        body: '{}',
      });
    });

    await openWildcardLogin(page);

    const submit = page.locator('button[type="submit"]');
    await expect(submit).toBeEnabled();
    await page.locator('#login-email').fill('redirect-origin@example.org');
    await submit.click();

    await expect.poll(() => redirectTo, { timeout: 15_000 }).not.toBeNull();

    const configuredOrigin = new URL(SITE_URL).origin;
    expect(redirectTo).toBe(`${configuredOrigin}/auth/callback`);
    expect(redirectTo).not.toContain('0.0.0.0');
  });

  test('a wildcard dev URL keeps an admin destination through the callback', async ({ page }) => {
    // An array, not `let value = null`: TypeScript cannot see an assignment
    // made inside the route callback, so it narrows the variable to `null` and
    // then to `never` after the assertion. The array keeps the read honest.
    const redirects: string[] = [];
    await page.route('**/auth/v1/otp**', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: AUTH_CORS_HEADERS });
        return;
      }
      const target = redirectTarget(route.request());
      if (target) redirects.push(target);
      await route.fulfill({
        status: 200,
        headers: AUTH_CORS_HEADERS,
        contentType: 'application/json',
        body: '{}',
      });
    });

    // The admin deep link is the destination. On the wildcard host the page
    // must hand it to the configured site's callback, not drop it.
    await openWildcardLogin(page, '/login?next=%2Fadmin%2Fcontent');
    expect(new URL(page.url()).searchParams.get('next')).toBe('/admin/content');

    const submit = page.locator('button[type="submit"]');
    await expect(submit).toBeEnabled();
    await page.locator('#login-email').fill('redirect-admin@example.org');
    await submit.click();

    await expect.poll(() => redirects[0] ?? null, { timeout: 15_000 }).not.toBeNull();
    const redirectTo = redirects[0];
    if (!redirectTo) throw new Error('the sign-in form did not build a callback URL');

    const configuredOrigin = new URL(SITE_URL).origin;
    expect(redirectTo).toBe(`${configuredOrigin}/auth/callback?next=%2Fadmin%2Fcontent`);
    expect(redirectTo).not.toContain('0.0.0.0');

    // Follow the callback with a deliberately invalid code: this exercises the
    // real route without a mailbox. The exchange fails, and the destination
    // must survive onto the sign-in page rather than be replaced by /account.
    //
    // The configured site can be a different port from the throwaway e2e
    // server, so keep the callback path but send it to the app under test.
    const app = new URL(APP_URL);
    const callback = new URL(redirectTo);
    callback.protocol = app.protocol;
    callback.host = app.host;
    callback.searchParams.set('code', 'invalid-e2e-code');
    await page.goto(callback.toString(), { waitUntil: 'domcontentloaded' });
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 20_000 });
    const settled = new URL(page.url());
    expect(settled.origin).toBe(callback.origin);
    expect(settled.searchParams.get('error')).toBe('Invalid_Token');
    expect(settled.searchParams.get('next')).toBe('/admin/content');
  });

  test('a wildcard page origin sends the reset callback to the configured site', async ({
    page,
  }) => {
    let redirectTo: string | null = null;
    await page.route('**/auth/v1/recover**', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: AUTH_CORS_HEADERS });
        return;
      }
      redirectTo = redirectTarget(route.request());
      await route.fulfill({
        status: 200,
        headers: AUTH_CORS_HEADERS,
        contentType: 'application/json',
        body: '{}',
      });
    });

    await openWildcardLogin(page);

    await page.getByRole('tab', { name: 'Password' }).click();
    await page.locator('#login-email').fill('redirect-origin@example.org');
    const forgot = page.getByRole('button', { name: /forgot/i });
    await expect(forgot).toBeEnabled();
    await forgot.click();

    await expect.poll(() => redirectTo, { timeout: 15_000 }).not.toBeNull();

    const configuredOrigin = new URL(SITE_URL).origin;
    expect(redirectTo).toBe(`${configuredOrigin}/auth/callback?next=%2Faccount%2Fupdate-password`);
    expect(redirectTo).not.toContain('0.0.0.0');
  });
});
