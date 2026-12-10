import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { submitLoginForm, waitForAuthCookie, waitForServerAcceptance } from './sign-in';
import { generateTotp, msRemainingInStep } from './totp';

/**
 * The seeded admin fixture, shared by the setup project, the admin suite and
 * the MFA step-up suite.
 *
 * The admin pages require a verified TOTP factor, so the only fixture that can
 * drive both `/admin` and `/auth/mfa` is an admin that has the factor. The
 * separate non-admin member fixture lives in `member-auth.ts`; it exists to
 * cover the account panel's optional policy, not as a second admin path.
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
 * Sign in as the seeded admin and return only once the session works.
 *
 * A failed navigation is not retried here — it means the form, the copy or the
 * credentials are wrong, and repeating it would only hide that. The shared
 * `submitLoginForm` recovers its own lost-cookie navigation once; this wrapper
 * retries only the two postconditions, once, from a fresh `/login`, because a
 * lost race with a loaded GoTrue is not a product failure.
 */
export async function signInWithPassword(page: Page, next = '/admin'): Promise<void> {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error(
      'E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be set for the seeded admin fixture'
    );
  }

  await submitLoginForm(page, ADMIN_EMAIL as string, ADMIN_PASSWORD as string, next);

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
      await submitLoginForm(page, ADMIN_EMAIL as string, ADMIN_PASSWORD as string, next);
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
