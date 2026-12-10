import { expect, type Page } from '@playwright/test';

/**
 * The password sign-in flow shared by the account-load, MFA challenge and MFA
 * lifecycle specs.
 *
 * The 750 ms sleep this replaces was a hydration guess: the tab button exists in
 * the server HTML before React attaches its click handler, so a click before
 * hydration did nothing. Retrying the click until the password field is visible
 * is deterministic on a slow runner and needs no delay.
 */
export async function submitLoginForm(
  page: Page,
  email: string,
  password: string,
  next = '/account?tab=settings'
): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await expect(page.locator('#login-email')).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    await page.locator('#auth-tab-password').click();
    await expect(page.locator('#login-password')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^authenticate$/i }).click();

  // The form navigates with `window.location.assign` as soon as the SDK
  // resolves, while the session cookie is written separately. The server can
  // therefore bounce back to /login before the cookie is visible, which showed
  // up as a 30s waitForURL timeout that passed only on retry.
  //
  // Do not race a second navigation against the form's own: an extra
  // `page.goto(next)` while the form is navigating aborts one document request,
  // and the account-load spec correctly treats an aborted account document as a
  // failure. Recover only after the wait has timed out, when nothing else is in
  // flight, and only if the session cookie exists.
  try {
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
  } catch (error) {
    // A closed page, a crash or a malformed URL is not the lost-cookie race;
    // rethrow it instead of starting a second navigation that hides it.
    if ((error as Error).name !== 'TimeoutError') throw error;
    await waitForAuthCookie(page, 15_000);
    if (!new URL(page.url()).pathname.startsWith('/login')) return;
    await page.goto(next, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
  }
}

/**
 * Wait for the cookie the server will read.
 *
 * The client can update the pathname before supabase-js commits the cookie; a
 * server navigation in that window carries no session and 307s back to
 * `/login`.
 */
export async function waitForAuthCookie(page: Page, timeout = 15_000): Promise<void> {
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).some((cookie) => /^sb-.*-auth-token/.test(cookie.name)),
      { timeout, message: 'the Supabase auth cookie was not committed after sign-in' }
    )
    .toBe(true);
}

/**
 * Ask the server whether it accepts the session, through the same cookie jar.
 * `/login` is the failure signal; `/auth/mfa` is an accepted AAL1 session.
 */
export async function waitForServerAcceptance(
  page: Page,
  timeout = 15_000,
  probe = '/account?tab=settings'
): Promise<void> {
  await expect
    .poll(async () => new URL((await page.request.get(probe)).url()).pathname, {
      timeout,
      message: `the server did not accept the session at ${probe}`,
    })
    .not.toBe('/login');
}
