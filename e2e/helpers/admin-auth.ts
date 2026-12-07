import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { generateTotp, msRemainingInStep } from './totp';

/**
 * The seeded admin fixture, shared by the setup project, the admin suite and
 * the MFA step-up suite.
 *
 * There is deliberately one account, not two. The admin pages require a
 * verified TOTP factor, so a "plain admin" can no longer reach them; the only
 * fixture that can drive both `/admin` and `/auth/mfa` is an admin that has
 * the factor. Keeping a second, non-MFA account would be a parallel auth path
 * whose only purpose is to be half-covered.
 *
 * The TOTP secret is read only from the e2e build or CI. Playwright sets
 * `NEXT_E2E_BUILD=true`; a production build never imports this module, and the
 * explicit guard means a future script that does gets an error rather than a
 * usable production credential.
 */
export const ADMIN_EMAIL = Bun.env.E2E_ADMIN_EMAIL;
export const ADMIN_PASSWORD = Bun.env.E2E_ADMIN_PASSWORD;

/**
 * The storage state the setup project writes and the admin suite consumes.
 *
 * One owner, because the writer and the reader used to spell
 * `path.join(import.meta.dirname, '.auth', 'admin.json')` independently. A
 * drift between them surfaced as `Error reading storage state from …`, which
 * names neither the file that wrote it nor the one that should have. This
 * module owns the fixture — credentials, TOTP guard, path — so it is the
 * natural home. Relative to `e2e/helpers/`, one level below `e2e/.auth`.
 */
export const ADMIN_STORAGE_STATE = path.join(import.meta.dirname, '..', '.auth', 'admin.json');

export function readAdminTotpSecret(): string | null {
  if (Bun.env.NEXT_E2E_BUILD !== 'true' && !Bun.env.CI) {
    throw new Error(
      'E2E_ADMIN_TOTP_SECRET is test-only; refusing to read it outside the e2e build or CI'
    );
  }
  return Bun.env.E2E_ADMIN_TOTP_SECRET ?? null;
}

/**
 * Fill and submit the password form, then wait until the app has navigated off
 * `/login`.
 *
 * The wait is on the pathname, not the full URL: `?next=/admin` itself contains
 * `/admin`, so a full-string match would resolve before sign-in completed.
 */
async function submitPasswordForm(page: Page, next: string): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.locator('#auth-tab-password').click();
  await page.locator('#login-email').fill(ADMIN_EMAIL as string);
  await page.locator('#login-password').fill(ADMIN_PASSWORD as string);
  // The submit button, not the "Existing Personnel? Sign In" mode toggle in
  // the footer — /sign in/i matches the toggle, which flips the form into
  // sign-up mode and never navigates.
  await page.getByRole('button', { name: /^authenticate$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

/**
 * Wait for the session cookie the server will read.
 *
 * The client router can update the pathname before supabase-js commits the
 * cookie. A server navigation issued in that window carries no cookie and 307s
 * back to `/login` — the CI shard saw exactly that. Ten seconds is four times
 * the measured 2.7 s on an idle machine, and it is not enough headroom on a
 * two-worker run: the MFA suite timed out here once.
 */
async function waitForAuthCookie(page: Page, timeout: number): Promise<void> {
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).some((cookie) => /^sb-.*-auth-token/.test(cookie.name)),
      { timeout, message: 'the Supabase auth cookie was not committed after sign-in' }
    )
    .toBe(true);
}

/**
 * A gated route every seeded fixture is shut out of when signed out: an AAL1
 * admin is sent to the MFA challenge, an AAL2 admin gets the page, and a dead
 * session is sent to `/login`.
 *
 * A fixed probe, not the caller's destination, because `visual-editor-shell`
 * signs in with `next = '/'` and a public route answers `/` whether the session
 * works or not.
 */
const SESSION_PROBE = '/account?tab=settings';

/**
 * Wait until the server accepts the committed session, not just until the jar
 * holds a cookie.
 *
 * The two are different: a cold or rate-limited GoTrue `getUser` makes a gated
 * route bounce to `/login` while the cookie is already present, and the helper
 * returned before that happened. Asking the server — through the same context,
 * so the same cookie jar — is the only postcondition that matches what the
 * callers then assert. `/login` is the failure; the MFA challenge
 * (`/auth/mfa`) is an accepted AAL1 session, and a caller that needs AAL2
 * asserts the challenge itself.
 */
async function waitForServerAcceptance(page: Page, timeout: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await page.request.get(SESSION_PROBE);
        return new URL(response.url()).pathname;
      },
      { timeout, message: `the server did not accept the session at ${SESSION_PROBE}` }
    )
    .not.toBe('/login');
}

/**
 * Sign in as the seeded admin and return only once the session works.
 *
 * The form submission is not retried — a failed navigation means the form, the
 * copy or the credentials are wrong, and repeating it would only hide that. The
 * two postconditions are retried once, because a lost race with a loaded GoTrue
 * is not a product failure: the second attempt starts from a fresh `/login`
 * and must still satisfy both.
 */
export async function signInWithPassword(page: Page, next = '/admin'): Promise<void> {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error(
      'E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be set for the seeded admin fixture'
    );
  }

  await submitPasswordForm(page, next);

  for (let attempt = 1; ; attempt += 1) {
    // The retry gets smaller budgets on purpose. A genuine double failure has
    // to report its own error inside the 60 s test timeout, and the measured
    // sign-in is 2.5–3.4 s, so only a failing poll ever reaches these numbers:
    // 15 + 15 s, then 6 + 8 s, plus two form submissions.
    const cookieBudget = attempt === 1 ? 15_000 : 6_000;
    const acceptanceBudget = attempt === 1 ? 15_000 : 8_000;
    try {
      await waitForAuthCookie(page, cookieBudget);
      await waitForServerAcceptance(page, acceptanceBudget);
      return;
    } catch (error) {
      if (attempt >= 2) throw error;
      console.warn(
        `[e2e] sign-in did not settle (${(error as Error).message}); retrying once from /login`
      );
      // Drop whatever the first attempt left behind. `/login` redirects an
      // authenticated visitor, so retrying with the old cookie would land on
      // the destination with no form to fill — a worse failure than the one
      // being retried.
      await page.context().clearCookies();
      await submitPasswordForm(page, next);
    }
  }
}

/**
 * Fill a current TOTP code, waiting out a code rollover when the window is
 * nearly over. A code with a second left is a flaky failure that looks like a
 * product bug, so the wait is part of the fixture rather than a test skip.
 */
export async function fillTotpCode(page: Page, secret: string): Promise<void> {
  const remaining = msRemainingInStep();
  if (remaining < 5_000) await Bun.sleep(remaining + 1_000);
  await page.locator('#code').fill(await generateTotp(secret));
}

/**
 * Answer a `/auth/mfa` challenge and wait until the destination gate lets the
 * page through. The challenge page writes the AAL2 session to cookies, so the
 * caller can continue through the normal server gate afterwards.
 */
export async function completeMfaChallenge(page: Page, secret: string): Promise<void> {
  await expect(page.locator('#code')).toBeVisible({ timeout: 20_000 });
  await fillTotpCode(page, secret);
  await page.getByRole('button', { name: /verify & continue/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/mfa'), { timeout: 20_000 });
}
