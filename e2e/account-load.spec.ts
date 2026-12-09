import { expect, type Page, type Response, test } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  completeMfaChallenge,
  readAdminTotpSecret,
} from './helpers/admin-auth';
import { MEMBER_EMAIL, MEMBER_PASSWORD } from './helpers/member-auth';
import { submitLoginForm, waitForAuthCookie } from './helpers/sign-in';

/**
 * Repeated real loads of the account page must not request a missing document,
 * RSC payload or Next asset from the account route family.
 *
 * The failure this pins: after the password form succeeded, `router.push` was
 * followed by `router.refresh()`. The refresh named `/account` in its
 * `next-url`, but kept the current `/login/__PAGE__` segment tree; Next served
 * that mismatched prefetch from its prerender cache as a 404. A full document
 * navigation after sign-in avoids it. The test attaches its listeners before
 * sign-in, so it fails on that pre-navigation request, not only on a reload.
 *
 * Both roles use seeded fixtures. The member has no MFA factor, so its panel
 * shows the optional policy and Enable 2FA; the admin has one verified factor,
 * so its panel shows the required policy and no Remove control. Each case skips
 * cleanly when its fixture is absent, the same discipline as the MFA challenge
 * spec.
 */

const ADMIN_SECRET = readAdminTotpSecret();

const ACCOUNT_LOAD_TIMEOUT = 120_000;

type AccountFailure = {
  url: string;
  status?: number;
  error?: string;
  resourceType: string;
};

/**
 * Count the whole account route family: the document, every `_rsc` prefetch or
 * refresh, and every Next asset (`/_next/static/`) loaded by the page.
 *
 * The origin is deliberately not part of the predicate. A request for
 * `/account` on the wrong origin is still a request the account page makes,
 * and it should fail this test.
 *
 * One exception is named, not silent: the local harness serves HTTP, and
 * Chrome can upgrade a speculative prefetch of `http://localhost:<port>` to
 * HTTPS. That request cannot connect because the test server has no TLS, and
 * it is not an app response. Production is HTTPS and has no such request.
 */
function watchAccountRequests(page: Page, appOrigin: string): AccountFailure[] {
  const failures: AccountFailure[] = [];
  const app = new URL(appOrigin);

  const isLocalHttpsUpgrade = (url: URL): boolean =>
    app.protocol === 'http:' &&
    app.hostname === 'localhost' &&
    url.protocol === 'https:' &&
    url.hostname === app.hostname &&
    url.port === app.port;

  const isAccountPath = (pathname: string): boolean =>
    pathname === '/account' || pathname.startsWith('/account/');

  const isWatched = (rawUrl: string): boolean => {
    const url = new URL(rawUrl);
    if (isLocalHttpsUpgrade(url)) return false;
    return isAccountPath(url.pathname) || url.pathname.startsWith('/_next/static/');
  };

  // A signed-out speculative prefetch of `/account` gets a 307 to `/login`.
  // That is an expected auth redirect, not an account failure. Any other
  // non-2xx response, including a 3xx to somewhere else, fails the test.
  const isLoginRedirect = (response: Response): boolean => {
    if (response.status() < 300 || response.status() >= 400) return false;
    const location = response.headers().location;
    if (!location) return false;
    try {
      return new URL(location, response.url()).pathname.startsWith('/login');
    } catch {
      return false;
    }
  };

  page.on('response', (response) => {
    if (isWatched(response.url()) && !response.ok() && !isLoginRedirect(response)) {
      failures.push({
        url: response.url(),
        status: response.status(),
        resourceType: response.request().resourceType(),
      });
    }
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    // A full document navigation cancels an in-flight RSC fetch. No response
    // is produced, so this is not a failed response. A non-aborted transport
    // error, and every failed script or stylesheet, still fails the test.
    const isCancelledAccountFetch =
      request.failure()?.errorText === 'net::ERR_ABORTED' &&
      request.resourceType() === 'fetch' &&
      isAccountPath(url.pathname);
    if (isWatched(request.url()) && !isCancelledAccountFetch) {
      failures.push({
        url: request.url(),
        error: request.failure()?.errorText,
        resourceType: request.resourceType(),
      });
    }
  });
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      message.text().includes('404') &&
      (message.text().includes('/account') || message.location().url.includes('/account'))
    ) {
      failures.push({
        url: message.location().url,
        error: message.text(),
        resourceType: 'console',
      });
    }
  });

  return failures;
}

function describeFailures(failures: AccountFailure[]): string {
  return failures.map((failure) => JSON.stringify(failure)).join('\n');
}

function mfaPanel(page: Page) {
  return page.locator('div.civic-panel').filter({ hasText: 'Two-Factor Authentication' }).last();
}

async function expectAdminPanel(page: Page) {
  const panel = mfaPanel(page);
  await expect(panel.getByText(/2FA is currently active/i)).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(/Required for administrators/i)).toBeVisible();
  await expect(panel.getByText(/Administrator accounts must keep two-factor/i)).toBeVisible();
  await expect(panel.getByText(/Loading two-factor settings/i)).toHaveCount(0);
  await expect(panel.getByText(/Could not load your two-factor settings/i)).toHaveCount(0);
  // The fixture has one factor, so removing it must not be offered.
  await expect(panel.getByRole('button', { name: /^Remove / })).toHaveCount(0);
}

async function expectMemberPanel(page: Page) {
  await expect(page.getByText(/Optional for your account/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Required for administrators/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Enable 2FA$/i })).toBeVisible();
  await expect(page.getByText(/Loading two-factor settings/i)).toHaveCount(0);
  await expect(page.getByText(/Could not load your two-factor settings/i)).toHaveCount(0);
}

test.describe('account repeated loads', () => {
  test.setTimeout(ACCOUNT_LOAD_TIMEOUT);

  test('seeded admin loads /account repeatedly without an account-route failure', async ({
    page,
  }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_SECRET,
      'set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and E2E_ADMIN_TOTP_SECRET to run'
    );
    const appOrigin = test.info().project.use.baseURL;
    expect(appOrigin, 'the Playwright project must set baseURL').toBeTruthy();
    const failures = watchAccountRequests(page, appOrigin as string);

    await submitLoginForm(page, ADMIN_EMAIL as string, ADMIN_PASSWORD as string);
    await waitForAuthCookie(page);
    // The document lands on /account before the server gate redirects an AAL1
    // admin to /auth/mfa. Poll for the challenge or the real panel instead of
    // sleeping; a slow runner gets the same answer without a fixed delay.
    await expect
      .poll(
        async () => {
          if (
            await page
              .locator('#code')
              .isVisible()
              .catch(() => false)
          )
            return 'mfa';
          if (
            await page
              .getByText(/2FA is currently active/i)
              .isVisible()
              .catch(() => false)
          ) {
            return 'account';
          }
          return 'pending';
        },
        { timeout: 30_000, message: 'the account gate neither challenged nor rendered' }
      )
      .not.toBe('pending');
    if (new URL(page.url()).pathname === '/auth/mfa') {
      await completeMfaChallenge(page, ADMIN_SECRET as string);
    }
    await expect(page).toHaveURL(/\/account\?tab=settings/);
    await expectAdminPanel(page);

    for (let load = 2; load <= 4; load += 1) {
      await page.goto('/account?tab=settings', { waitUntil: 'load' });
      await expectAdminPanel(page);
    }

    expect(failures, describeFailures(failures)).toEqual([]);
  });

  test('seeded member loads /account repeatedly without an account-route failure', async ({
    page,
  }) => {
    test.skip(
      !MEMBER_EMAIL || !MEMBER_PASSWORD,
      'set E2E_MEMBER_EMAIL and E2E_MEMBER_PASSWORD to run the seeded member'
    );
    const appOrigin = test.info().project.use.baseURL;
    expect(appOrigin, 'the Playwright project must set baseURL').toBeTruthy();
    const failures = watchAccountRequests(page, appOrigin as string);

    await submitLoginForm(page, MEMBER_EMAIL as string, MEMBER_PASSWORD as string);
    await waitForAuthCookie(page);
    await expect(page).toHaveURL(/\/account/);
    await expectMemberPanel(page);

    for (let load = 2; load <= 4; load += 1) {
      await page.goto('/account?tab=settings', { waitUntil: 'load' });
      await expectMemberPanel(page);
    }

    expect(failures, describeFailures(failures)).toEqual([]);
  });
});
