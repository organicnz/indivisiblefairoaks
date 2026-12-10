import { expect, type Page } from '@playwright/test';
import { parseSupabaseAuthSession } from '../../src/lib/supabase-auth-cookie';

/**
 * One timeout for the whole sign-in path.
 *
 * Every wait in this module used to carry its own number (20 s, 15 s, 30 s,
 * 15 s, 6 s, 8 s), and the `admin-auth` wrapper carried a second retry policy
 * with comments that disagreed about what was retried. A lost cookie race and
 * a broken form then produced the same report. The sign-in measured on this
 * host is 2.5–3.4 s; 20 s is the budget for one attempt, and it is long enough
 * for a loaded GoTrue and short enough that two attempts stay inside a 60 s
 * test.
 */
export const SIGN_IN_TIMEOUT_MS = 20_000;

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
  next = '/account?tab=settings',
  timeoutMs = SIGN_IN_TIMEOUT_MS
): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await expect(page.locator('#login-email')).toBeVisible({ timeout: timeoutMs });
  await expect(async () => {
    await page.locator('#auth-tab-password').click();
    await expect(page.locator('#login-password')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: timeoutMs });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^authenticate$/i }).click();

  // The form navigates with `window.location.assign` as soon as the SDK
  // resolves, while the session cookie is written separately. The server can
  // therefore bounce back to /login before the cookie is visible, which showed
  // up as a waitForURL timeout that passed only on retry.
  //
  // Do not race a second navigation against the form's own: an extra
  // `page.goto(next)` while the form is navigating aborts one document request,
  // and the account-load spec correctly treats an aborted account document as a
  // failure. Recover only after the wait has timed out, when nothing else is in
  // flight, and only if a complete session cookie exists.
  try {
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: timeoutMs });
  } catch (error) {
    // A closed page, a crash or a malformed URL is not the lost-cookie race;
    // rethrow it instead of starting a second navigation that hides it.
    if (!isTimeoutError(error)) throw error;
    await waitForAuthCookie(page, timeoutMs);
    if (!new URL(page.url()).pathname.startsWith('/login')) return;
    await page.goto(next, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: timeoutMs });
  }
}

/**
 * Wait until the browser holds a complete, usable session.
 *
 * A name check is not enough. `@supabase/ssr` chunks a large session into
 * `sb-<ref>-auth-token.0`, `.1`, … and a jar with `.0` but no `.1` still
 * matches the name pattern while the SDK decodes it to no session. The server
 * acceptance probe can then pass on a stale cookie while the next POST carries
 * no `Authorization` header and GoTrue answers `Auth session missing!`. The
 * parser mirrors the SDK's chunk rules and requires both tokens.
 */
export async function waitForAuthCookie(page: Page, timeout = SIGN_IN_TIMEOUT_MS): Promise<void> {
  await expect
    .poll(async () => parseSupabaseAuthSession(await page.context().cookies()) !== null, {
      timeout,
      message: 'the browser did not hold a complete Supabase auth session after sign-in',
    })
    .toBe(true);
}

/**
 * Ask the server whether it accepts the session, through the same cookie jar.
 * `/login` is the failure signal; `/auth/mfa` is an accepted AAL1 session.
 */
export async function waitForServerAcceptance(
  page: Page,
  timeout = SIGN_IN_TIMEOUT_MS,
  probe = '/account?tab=settings'
): Promise<void> {
  await expect
    .poll(async () => new URL((await page.request.get(probe)).url()).pathname, {
      timeout,
      message: `the server did not accept the session at ${probe}`,
    })
    .not.toBe('/login');
}

/**
 * Sign in and verify the postconditions, as the one owner of the retry policy.
 *
 * A timeout is retried once from a clean cookie jar: a lost race with a loaded
 * GoTrue is not a product failure. Any other error is rethrown immediately — a
 * wrong credential, a missing form or a server 500 must fail the test on its
 * own evidence, not be repeated. The form's own bounce recovery stays inside
 * `submitLoginForm`; this function never starts a second navigation while the
 * form's navigation is still in flight.
 */
export async function signInWithCredentials(
  page: Page,
  email: string,
  password: string,
  next = '/admin',
  timeoutMs = SIGN_IN_TIMEOUT_MS
): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (attempt > 1) await page.context().clearCookies();
    try {
      await submitLoginForm(page, email, password, next, timeoutMs);
      await waitForAuthCookie(page, timeoutMs);
      await waitForServerAcceptance(page, timeoutMs);
      return;
    } catch (error) {
      if (attempt === 2 || !isTimeoutError(error)) throw error;
      console.warn(
        `[e2e] sign-in attempt ${attempt} timed out (${(error as Error).message}); retrying once from /login`
      );
    }
  }
}

/**
 * Timeout errors are the only transient sign-in failure this module retries.
 *
 * Playwright names both its navigation and poll timeouts `TimeoutError`; the
 * message check covers an older runner. The recovery branch above uses the same
 * predicate, so the two policies cannot drift.
 */
export function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'TimeoutError' || /timed out|timeout/i.test(error.message);
}
