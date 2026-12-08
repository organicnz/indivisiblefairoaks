import { expect, type Page, test } from '@playwright/test';
import { gotoHydrated } from './helpers/navigation';

/**
 * Navbar account entry point.
 *
 * The right side of the header must always offer an account path:
 * signed-out visitors see Sign In (→ /login); signed-in users see a
 * profile icon (→ /account). These run sessionless, so they assert the
 * signed-out state — the profile-icon state is covered by the login flow
 * (Supabase session required).
 */

test.describe('navbar account entry', () => {
  test('desktop header shows Sign In linking to /login when signed out', async ({ page }) => {
    await gotoHydrated(page, '/');

    const signIn = page.getByRole('link', { name: 'Sign In' });
    await expect(signIn).toBeVisible();
    await expect(signIn).toHaveAttribute('href', '/login');

    await signIn.click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('mobile drawer offers Sign In linking to /login', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHydrated(page, '/');

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    // The open dialog marks the header inert, so the trigger is intentionally
    // outside the accessibility tree here; assert the drawer's own account link.
    const account = page.getByRole('link', { name: 'Sign in to your account' });
    await expect(account).toBeVisible();
    await expect(account).toHaveAttribute('href', '/login');
  });

  test('tablet viewport (1024) shows the inline account entry, not a drawer', async ({ page }) => {
    // The nav row starts at md and the drawer is md:hidden, so 1024 gets the
    // two-tier desktop header. This test used to expect a drawer here, from
    // when the row only appeared at xl — and that assumption is exactly what
    // let the account entry go missing between 768 and 1279.
    await page.setViewportSize({ width: 1024, height: 800 });
    await gotoHydrated(page, '/');

    const signIn = page.getByRole('link', { name: 'Sign in to your account' });
    await expect(signIn).toBeVisible();
    await expect(signIn).toHaveAttribute('href', '/login');
    await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeHidden();

    const overflow = await page.evaluate(() => {
      const row = document.querySelector('header > div > div');
      if (!row) return 'no-row';
      return (row as HTMLElement).scrollWidth <= (row as HTMLElement).clientWidth + 1
        ? 'fits'
        : `overflow ${(row as HTMLElement).scrollWidth - (row as HTMLElement).clientWidth}px`;
    });
    expect(overflow).toBe('fits');
  });
});

/**
 * The magic-link failure copy and client cooldown come from the Supabase
 * error, not from a generic fallback. Mock the OTP endpoint so both paths are
 * exercised without sending an email.
 */
const AUTH_CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
};

async function mockOtpError(page: Page, messages: string | string[]) {
  const queue = Array.isArray(messages) ? [...messages] : [messages];
  await page.route('**/auth/v1/otp**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: AUTH_CORS_HEADERS });
      return;
    }
    // A sequence lets one test exercise both a short window that expires and a
    // longer one that must survive a reload. The last message repeats.
    const message = queue.length > 1 ? (queue.shift() ?? queue[0]) : queue[0];
    await route.fulfill({
      status: 429,
      headers: AUTH_CORS_HEADERS,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 429,
        error_code: 'over_email_send_rate_limit',
        msg: message,
      }),
    });
  });
}

async function mockAuthSuccess(
  page: Page,
  endpoint: 'otp' | 'recover' | 'signup',
  onRequest?: () => void
) {
  await page.route(`**/auth/v1/${endpoint}**`, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: AUTH_CORS_HEADERS });
      return;
    }
    onRequest?.();
    await route.fulfill({
      status: 200,
      headers: AUTH_CORS_HEADERS,
      contentType: 'application/json',
      body: '{}',
    });
  });
}

async function mockOtpSuccess(page: Page) {
  await mockAuthSuccess(page, 'otp');
}

test.describe('login form email limits', () => {
  test('holds the magic-link action for the per-address cooldown, including across reloads', async ({
    page,
  }) => {
    await mockOtpError(page, [
      'For security purposes, you can only request this after 2 seconds.',
      'For security purposes, you can only request this after 60 seconds.',
    ]);
    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    const submit = page.locator('button[type="submit"]');
    await submit.click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Please wait 2 seconds' })
    ).toContainText('Please wait 2 seconds before requesting another email.');
    await expect(submit).toBeDisabled();
    await expect(submit).toBeEnabled({ timeout: 5_000 });

    // A second error with a longer cooldown must survive a reload: the server
    // limit is mirrored in localStorage, so a fresh page cannot immediately
    // spend another slot of the project-wide email quota.
    await submit.click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Please wait 60 seconds' })
    ).toContainText('Please wait 60 seconds before requesting another email.');
    await expect(submit).toBeDisabled();

    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    await expect(submit).toBeDisabled();
    await expect(page.getByText('Email actions are paused')).toBeVisible();
  });

  test('starts a persisted cooldown after a successful magic-link send', async ({ page }) => {
    await mockOtpSuccess(page);
    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    const submit = page.locator('button[type="submit"]');
    await submit.click();

    await expect(page.getByRole('status').filter({ hasText: 'secure sign-in link' })).toContainText(
      'secure sign-in link'
    );
    await expect(submit).toContainText('Initialize Link');
    await expect(submit).toBeDisabled();

    // The successful send starts the same 60-second pause the server enforces;
    // a reload must not immediately spend another slot of the email quota.
    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    await expect(submit).toBeDisabled();
    await expect(page.getByText('Email actions are paused')).toBeVisible();
  });

  test('an already-open tab receives the cooldown without a reload', async ({ context, page }) => {
    const second = await context.newPage();
    await mockOtpError(page, 'For security purposes, you can only request this after 60 seconds.');
    await gotoHydrated(page, '/login');
    await gotoHydrated(second, '/login');

    await page.locator('#login-email').fill('organizer@example.org');
    await page.locator('button[type="submit"]').click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Please wait 60 seconds' })
    ).toBeVisible();

    await expect(second.locator('button[type="submit"]')).toBeDisabled();
    await expect(second.getByText('Email actions are paused')).toBeVisible();
    await second.close();
  });

  test('sends one reset request and starts the shared cooldown', async ({ page }) => {
    let recoverRequests = 0;
    await mockAuthSuccess(page, 'recover', () => {
      recoverRequests += 1;
    });
    await gotoHydrated(page, '/login');
    await page.getByRole('tab', { name: /password/i }).click();
    await page.locator('#login-email').fill('organizer@example.org');

    const forgot = page.getByRole('button', { name: 'Forgot?' });
    await forgot.evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });

    await expect(
      page.getByRole('status').filter({ hasText: 'Password reset link sent' })
    ).toBeVisible();
    expect(recoverRequests).toBe(1);
    await expect(forgot).toBeDisabled();
    await expect(page.getByText('Email actions are paused')).toBeVisible();

    await gotoHydrated(page, '/login');
    await page.getByRole('tab', { name: /password/i }).click();
    await expect(page.getByRole('button', { name: 'Forgot?' })).toBeDisabled();
  });

  test('starts the persisted cooldown after a successful sign-up', async ({ page }) => {
    await mockAuthSuccess(page, 'signup');
    await gotoHydrated(page, '/login');
    await page.getByRole('button', { name: /New Recruit/ }).click();
    await page.getByRole('tab', { name: /password/i }).click();
    await page.locator('#login-email').fill('new-organizer@example.org');
    await page.locator('#login-password').fill('password-123');

    const submit = page.locator('button[type="submit"]');
    await submit.click();
    await expect(page.getByRole('status').filter({ hasText: 'Account created' })).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(page.getByText('Email actions are paused')).toBeVisible();

    await gotoHydrated(page, '/login');
    await expect(submit).toBeDisabled();
  });

  test('keeps the pause when cooldown storage cannot be written', async ({ page }) => {
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
        if (key === 'ifo:auth-email-cooldown:v1') {
          throw new DOMException('QuotaExceededError');
        }
        return setItem.call(this, key, value);
      };
    });
    await mockOtpSuccess(page);
    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    const submit = page.locator('button[type="submit"]');
    await submit.click();

    await expect(page.getByRole('status').filter({ hasText: 'secure sign-in link' })).toBeVisible();
    await expect(page.getByText('Email actions are paused')).toBeVisible();

    // The interval used to treat the failed write as an empty store and clear
    // the pause on its first tick. The in-memory fallback must hold.
    await page.waitForTimeout(1600);
    await expect(submit).toBeDisabled();
    await expect(page.getByText('Email actions are paused')).toBeVisible();
  });

  test('names the hourly quota without inventing a cooldown', async ({ page }) => {
    await mockOtpError(page, 'email rate limit exceeded');
    await gotoHydrated(page, '/login');
    await page.locator('#login-email').fill('organizer@example.org');
    const submit = page.locator('button[type="submit"]');
    await submit.click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'hourly authentication email limit' })
    ).toContainText('hourly authentication email limit');
    await expect(submit).toBeEnabled();
    await expect(page.getByRole('tab', { name: /password/i })).toBeEnabled();
  });
});
