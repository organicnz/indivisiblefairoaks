import { expect, type Page, test } from '@playwright/test';
import { completeMfaChallenge, readAdminTotpSecret } from './helpers/admin-auth';

/**
 * Repeated real loads of the account page must not request a missing RSC or
 * document from the account route family.
 *
 * The failure this pins: after the password form succeeded, `router.push` was
 * followed by `router.refresh()`. The refresh named `/account` in its
 * `next-url`, but kept the current `/login/__PAGE__` segment tree; Next served
 * that mismatched prefetch from its prerender cache as a 404. A full document
 * navigation after sign-in avoids it. The test attaches its listeners before
 * sign-in, so it fails on that pre-navigation request, not only on a reload.
 *
 * The member half creates a disposable account, so it follows the repository's
 * write-test rule: `E2E_ALLOW_DB_WRITES=1` is a separate opt-in. The admin half
 * always runs and exercises the login navigation that produced the 404.
 */

const SUPABASE_URL = Bun.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = Bun.env.SUPABASE_SECRET_KEY;
const ALLOW_WRITES = Bun.env.E2E_ALLOW_DB_WRITES === '1';
const MEMBER_PREFIX = 'e2e-account-load-';
const ADMIN_EMAIL = Bun.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = Bun.env.E2E_ADMIN_PASSWORD;
const ADMIN_SECRET = readAdminTotpSecret();

type AccountFailure = {
  url: string;
  status?: number;
  error?: string;
  resourceType: string;
};

function watchAccountRequests(page: Page): AccountFailure[] {
  const failures: AccountFailure[] = [];
  // Count requests to the app under test. The local suite serves HTTP, and
  // Chrome can upgrade a speculative `/account` prefetch to HTTPS; that becomes
  // cross-origin against the HTTP test server and cannot connect. It is a
  // harness artifact, not an app response, so it is outside this assertion.
  // Production is HTTPS and runs the same spec against the same origin.
  const isAccount = (url: string) => {
    const parsed = new URL(url);
    return (
      (parsed.pathname === '/account' || parsed.pathname.startsWith('/account/')) &&
      parsed.origin === new URL(page.url()).origin
    );
  };

  page.on('response', (response) => {
    if (isAccount(response.url()) && response.status() >= 400) {
      failures.push({
        url: response.url(),
        status: response.status(),
        resourceType: response.request().resourceType(),
      });
    }
  });
  page.on('requestfailed', (request) => {
    // A navigation cancels an in-flight prefetch. That is not a server failure;
    // a 4xx/5xx response or a real transport error still fails this test.
    if (isAccount(request.url()) && request.failure()?.errorText !== 'net::ERR_ABORTED') {
      failures.push({
        url: request.url(),
        error: request.failure()?.errorText,
        resourceType: request.resourceType(),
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

async function signInAtLogin(page: Page, email: string, password: string) {
  await page.goto(`/login?next=${encodeURIComponent('/account?tab=settings')}`);
  await page.locator('#login-email').waitFor({ state: 'visible' });
  await page.waitForTimeout(750);
  await page.locator('#auth-tab-password').click();
  await page.locator('#login-password').waitFor({ state: 'visible' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^authenticate$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
}

async function createDisposableMember(): Promise<{
  id: string;
  email: string;
  password: string;
}> {
  const email = `${MEMBER_PREFIX}${Date.now()}-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = `e2e-${crypto.randomUUID()}`;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY as string,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = (await response.json().catch(() => null)) as { id?: string } | null;
  if (!response.ok || !body?.id) {
    throw new Error(`could not create the disposable member: ${response.status}`);
  }
  return { id: body.id, email, password };
}

async function deleteDisposableMember(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: 'DELETE',
    headers: {
      apikey: SERVICE_KEY as string,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
  });
}

test.describe('account repeated loads', () => {
  test.setTimeout(120_000);

  test('seeded admin loads /account repeatedly without an account-route failure', async ({
    page,
  }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_SECRET,
      'set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and E2E_ADMIN_TOTP_SECRET to run'
    );
    const failures = watchAccountRequests(page);

    await signInAtLogin(page, ADMIN_EMAIL as string, ADMIN_PASSWORD as string);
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
      await page.goto('/account?tab=settings', { waitUntil: 'domcontentloaded' });
      await expectAdminPanel(page);
    }

    expect(failures, describeFailures(failures)).toEqual([]);
  });

  test('disposable member loads /account repeatedly without an account-route failure', async ({
    page,
  }) => {
    test.skip(
      !ALLOW_WRITES || !SUPABASE_URL || !SERVICE_KEY,
      'set E2E_ALLOW_DB_WRITES=1 plus NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY to run the disposable member'
    );

    const failures = watchAccountRequests(page);
    const member = await createDisposableMember();

    try {
      await signInAtLogin(page, member.email, member.password);
      await expect(page).toHaveURL(/\/account/);

      await expectMemberPanel(page);
      for (let load = 2; load <= 4; load += 1) {
        await page.goto('/account?tab=settings', { waitUntil: 'domcontentloaded' });
        await expectMemberPanel(page);
      }
    } finally {
      await deleteDisposableMember(member.id);
    }

    expect(failures, describeFailures(failures)).toEqual([]);
  });
});
