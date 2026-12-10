import { expect, test } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './helpers/admin-auth';
import { submitLoginForm, waitForAuthCookie } from './helpers/sign-in';

/**
 * The two helpers that used to hide a missing session:
 *
 * 1. `waitForAuthCookie` accepted any cookie whose *name* looked like an auth
 *    cookie. A jar with `sb-<ref>-auth-token.0` but no `.1` matched, while the
 *    SDK decoded no session and the next POST carried no token. The first test
 *    fails against that name-only implementation.
 * 2. `submitLoginForm` recovered from a navigation that lost the cookie race.
 *    The second test forces exactly one lost navigation and fails if the
 *    recovery branch is removed.
 *
 * The root cause of the observed `Auth session missing!` is not the chunking:
 * a successful MFA verify revokes every other session of that user. That is
 * fixture concurrency and is fixed in `playwright.config.ts` (the storage
 * specs run in their own project before any verify, with one worker). These
 * tests keep the two guards honest so a future change cannot reintroduce a
 * silent pass.
 */

function encodedSession(): string {
  const json = JSON.stringify({
    access_token: 'e2e-access-token',
    refresh_token: 'e2e-refresh-token',
    expires_at: 9_999_999_999,
  });
  const base64 = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `base64-${base64}`;
}

test.describe('complete auth session, not just a cookie name', () => {
  test('rejects a chunked cookie when a chunk is missing', async ({ page, context, baseURL }) => {
    const encoded = encodedSession();
    const middle = Math.floor(encoded.length / 2);
    await context.addCookies([
      { name: 'sb-e2e-auth-token.0', value: encoded.slice(0, middle), url: baseURL as string },
    ]);

    // The name matches. The session does not exist. A name-only helper resolves
    // here, so the `rejects` assertion is the regression test.
    await expect(waitForAuthCookie(page, 500)).rejects.toThrow(/complete/i);
  });

  test('accepts the same cookie once both chunks are present', async ({
    page,
    context,
    baseURL,
  }) => {
    const encoded = encodedSession();
    const middle = Math.floor(encoded.length / 2);
    await context.addCookies([
      { name: 'sb-e2e-auth-token.0', value: encoded.slice(0, middle), url: baseURL as string },
      { name: 'sb-e2e-auth-token.1', value: encoded.slice(middle), url: baseURL as string },
    ]);

    await waitForAuthCookie(page, 5_000);
  });
});

test.describe('sign-in navigation recovery', () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run the bounce recovery'
  );

  test('recovers one stalled sign-in navigation', async ({ page }) => {
    let releaseFirst!: () => void;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let held = false;

    await page.route(
      (url) => url.pathname === '/',
      async (route) => {
        // Hold the form's document navigation, so the browser stays on
        // `/login` for the whole wait. A 307 to `/login` is not enough: the
        // helper's URL predicate sees the provisional `/` before the server
        // resolves it, returns, and never reaches the recovery branch. Only a
        // navigation that has not committed can force the timeout the branch
        // exists for. A prefetch or RSC fetch is not the document navigation.
        if (!held && route.request().resourceType() === 'document') {
          held = true;
          await firstHeld;
          await route.abort('failed').catch(() => {});
          return;
        }
        await route.continue();
      }
    );

    // The 8 s budget reaches the form's `waitForURL`, times out, waits for the
    // complete cookie, and re-enters `/`. If the recovery branch is removed the
    // helper throws at the first timeout and this test fails with `held`
    // already true, which is the signal that the lost navigation happened.
    try {
      await submitLoginForm(page, ADMIN_EMAIL as string, ADMIN_PASSWORD as string, '/', 8_000);
    } finally {
      releaseFirst();
    }

    expect(held).toBe(true);
    expect(new URL(page.url()).pathname).toBe('/');
  });
});
