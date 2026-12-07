import { expect, test as setup } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_STORAGE_STATE,
  completeMfaChallenge,
  readAdminTotpSecret,
  signInWithPassword,
} from './helpers/admin-auth';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

/**
 * Seeded admin session for the suites that assert on rendered admin surfaces
 * instead of the login redirect.
 *
 * This is a `setup` project (see playwright.config.ts), not a beforeAll hook,
 * on purpose: a beforeAll that writes the storage file its own describe then
 * consumes via test.use cannot bootstrap itself. When the file does not exist
 * yet, fixture setup fails first and the in-flight hook is cancelled silently,
 * so every test reports a storage-state ENOENT instead of whatever actually
 * went wrong. This file has no test.use, so a failure here displays as itself.
 *
 * Requires E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD for an admin with a verified
 * TOTP factor, and E2E_ADMIN_TOTP_SECRET for that factor. The admin gate
 * requires AAL2, so the setup signs in, answers the challenge, and only then
 * writes the storage state. A signed-in admin without a verified factor is an
 * incomplete fixture; the setup writes MFA_ENROLLMENT_MARKER and the consuming
 * suite skips loudly rather than weakening the gate.
 */

/**
 * Record an incomplete fixture, tell the operator what to fix, and skip.
 *
 * Every precondition below ends the same way: write the marker the consuming
 * suite reads in its `beforeEach`, print the operator-facing instructions, then
 * skip with the reason Playwright shows in the annotation. Keeping that in one
 * place removes three copies of the console block and makes a fifth
 * precondition a declaration rather than another six-line stanza.
 *
 * `markerText` exists because the two answer different questions — the marker
 * says what the seed lacks, the annotation says what to do about it — and two
 * paths worded them differently.
 */
async function skipIncompleteFixture({
  reason,
  detail = [],
  marker = MFA_ENROLLMENT_MARKER,
  markerText = reason,
}: {
  reason: string;
  detail?: readonly string[];
  marker?: string;
  markerText?: string;
}): Promise<void> {
  if (detail.length > 0) {
    console.log('');
    console.log('ADMIN SEED INCOMPLETE — skipping seeded admin coverage.');
    for (const line of detail) console.log(line);
    console.log('');
  }
  // `Bun.write` creates the parent directory on the way. The marker is read by
  // the consuming suite in a beforeEach, after this project has finished.
  await Bun.write(marker, `${markerText}\n`);
  setup.skip(true, reason);
}

/**
 * Fail on the app's error boundary instead of timing out on admin copy.
 *
 * A missing server credential renders `src/app/error.tsx`, which contains no
 * MFA challenge and no directory, so the body assertion below would spend its
 * full 15 seconds and report a copy mismatch. The boundary's rendered headline
 * is the marker; the body is included for the actual server error.
 */
function assertNotErrorBoundary(text: string, stage: string): void {
  if (/something snapped/i.test(text)) {
    throw new Error(
      `The admin fixture reached the application error boundary ${stage}. ` +
        'The E2E web server could not perform the admin page server reads; check ' +
        'SUPABASE_SECRET_KEY (and the NEXT_PUBLIC_SUPABASE_* values) in its env. ' +
        `Page text: ${text.replace(/\s+/g, ' ').slice(0, 500)}`
    );
  }
}

setup.describe('seeded admin session', () => {
  setup.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run');

  setup('sign in as the seeded admin', async ({ page }) => {
    if (!Bun.env.SUPABASE_SECRET_KEY) {
      await skipIncompleteFixture({
        reason: 'SUPABASE_SECRET_KEY is not configured — admin pages cannot render',
        markerText: 'seeded e2e-admin requires SUPABASE_SECRET_KEY for admin reads',
      });
      return;
    }
    const totpSecret = readAdminTotpSecret();

    await signInWithPassword(page, '/admin');
    // The sign-in can resolve at `/admin` before its server redirect to the
    // challenge. Navigating to the admin surface makes that redirect happen.
    await page.goto('/admin/crm');

    // Classify by what rendered, not by pathname alone. The admin gate's
    // redirect can paint the challenge before the router updates the URL, and
    // an early `page.url().includes('/auth/mfa')` check missed it.
    await expect(page.locator('body')).toContainText(
      /security check|no authenticator app|constituent directory|enable 2fa|administrator privileges required|something snapped/i,
      { timeout: 15_000 }
    );
    // biome-ignore lint/performance/useDomNodeTextContent: this classifies rendered copy; textContent would also match hidden script/RSC payloads.
    let pageText = await page.locator('body').innerText();
    assertNotErrorBoundary(pageText, 'after sign-in');

    if (pageText.includes('No authenticator app is set up')) {
      await skipIncompleteFixture({
        reason: 'seeded e2e-admin has no verified TOTP factor — seed one first',
        markerText: 'seeded e2e-admin has no verified TOTP factor',
      });
      return;
    }

    if (pageText.includes('Security Check') || page.url().includes('/auth/mfa')) {
      if (!totpSecret) {
        await skipIncompleteFixture({
          reason: 'seeded e2e-admin needs E2E_ADMIN_TOTP_SECRET to answer its TOTP challenge',
          markerText:
            'seeded e2e-admin has a verified TOTP factor but E2E_ADMIN_TOTP_SECRET is unset',
        });
        return;
      }
      await completeMfaChallenge(page, totpSecret);
      await page.goto('/admin/crm');
      // biome-ignore lint/performance/useDomNodeTextContent: same rendered-copy rule as above.
      pageText = await page.locator('body').innerText();
      assertNotErrorBoundary(pageText, 'after the MFA challenge');
    }

    // A missing grant redirects to `/account?error=admin_required`. Treat only
    // that outcome as an environment problem. A copy or render regression must
    // fail this setup: catching every expectation failure made the suite report
    // "not an admin" for a page that simply no longer said "Constituent
    // Directory" in title case, so the admin surfaces were never exercised.
    const adminRequired =
      page.url().includes('error=admin_required') ||
      pageText.includes('Administrator Privileges Required');
    // The redirect can arrive at `/account?tab=settings` after Next resolves the
    // query, so the URL alone is not a durable signal. The enrollment panel's
    // own copy is.
    const enrollmentRequired = page.url().includes('mfa=enroll') || pageText.includes('Enable 2FA');

    if (enrollmentRequired) {
      await skipIncompleteFixture({
        reason: 'seeded e2e-admin has no verified TOTP factor — seed one or use an enrolled admin',
        markerText: 'seeded e2e-admin has no verified TOTP factor',
        detail: [
          'e2e-admin is an admin but has no verified TOTP factor.',
          'Admin pages now require MFA enrollment, so this fixture cannot reach',
          'the rendered admin surfaces. Run the seed script or enroll a factor for',
          'E2E_ADMIN_EMAIL and set E2E_ADMIN_TOTP_SECRET to its secret.',
        ],
      });
      return;
    }

    if (adminRequired) {
      // The marker is written only after the sign-in succeeded, so a missing
      // grant is never confused with a broken sign-in.
      await skipIncompleteFixture({
        reason: 'seeded e2e-admin lacks the profiles grant — run the dashboard statement above',
        marker: GRANT_MARKER,
        markerText: 'seeded e2e-admin lacks the profiles grant',
        detail: [
          'e2e-admin signed in but is not an admin.',
          'The dashboard SQL editor cannot grant this either: auth.uid() is null, so',
          'profiles_block_priv_esc rejects the update. On a STAGING project only, as',
          'the project owner, disable the trigger for this one statement:',
          '  alter table public.profiles disable trigger profiles_block_priv_esc;',
          "  update public.profiles set is_admin = true where email = 'e2e-admin@example.com';",
          '  alter table public.profiles enable trigger profiles_block_priv_esc;',
          'Never run that on production. See docs/staging-editor-save-test.md.',
        ],
      });
    }

    // The CRM heading is sentence case today. Matching it case-insensitively
    // keeps the gate on the admin surface rather than on one editorial choice.
    await expect(page.locator('body')).toContainText(/constituent directory/i, {
      timeout: 15_000,
    });
    // The `force` semantics of `rmSync` — do not fail when the file is already
    // gone — are what the marker wants, because a previous run may have left it
    // behind.
    await Bun.file(GRANT_MARKER)
      .unlink()
      .catch(() => {});
    await Bun.file(MFA_ENROLLMENT_MARKER)
      .unlink()
      .catch(() => {});
    // No `mkdir` here: Playwright's own `storageState({ path })` creates the
    // parent directory, so the explicit call was doing nothing but adding a
    // second way to make a directory.
    await page.context().storageState({ path: ADMIN_STORAGE_STATE });
  });
});
