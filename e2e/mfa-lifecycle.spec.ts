import { expect, test } from '@playwright/test';
import { generateTotp, msRemainingInStep } from './helpers/totp';

/**
 * The full authenticator lifecycle, on a disposable account.
 *
 * The seeded admin cannot be the subject: removing its only factor would break
 * every other authenticated suite, and re-enrolling it would replace the TOTP
 * secret the setup project signs in with. This test creates its own confirmed
 * user through the Admin API, drives enrollment → removal → re-enrollment
 * through the settings panel, and deletes the user afterwards.
 *
 * It writes to the configured Supabase project, so it follows the repository's
 * rule for write tests: `E2E_ALLOW_DB_WRITES=1` is a separate opt-in from the
 * credentials. Without it the test skips rather than leaving a user behind in
 * an unexpected project.
 */
const SUPABASE_URL = Bun.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = Bun.env.SUPABASE_SECRET_KEY;
const ALLOW_WRITES = Bun.env.E2E_ALLOW_DB_WRITES === '1';
const EMAIL_PREFIX = 'e2e-mfa-lifecycle-';
/** A previous run's user is stale after this; a concurrent run's is not. */
const STALE_AFTER_MS = 60 * 60_000;

const serviceHeaders = () => ({
  apikey: SERVICE_KEY as string,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
});

async function createDisposableUser(email: string, password: string): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: serviceHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = (await response.json().catch(() => null)) as {
    id?: string;
    message?: string;
    msg?: string;
  } | null;
  if (!response.ok || !body?.id) {
    throw new Error(
      `could not create the disposable user: ${response.status} ${body?.message ?? body?.msg ?? ''}`
    );
  }
  return body.id;
}

/**
 * A hard-killed runner never reaches the `finally`. Clean up users left by an
 * earlier interrupted run, but only ones old enough that they cannot belong to
 * a concurrent invocation of this spec.
 */
async function deleteStaleLifecycleUsers(): Promise<number> {
  let deleted = 0;
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=100`, {
      headers: serviceHeaders(),
    });
    if (!response.ok) break;
    const body = (await response.json().catch(() => null)) as {
      users?: { id: string; email?: string; created_at?: string }[];
    } | null;
    const users = body?.users ?? [];
    for (const user of users) {
      if (!user.email?.startsWith(EMAIL_PREFIX)) continue;
      const createdAt = user.created_at ? Date.parse(user.created_at) : Number.NaN;
      if (!Number.isFinite(createdAt) || Date.now() - createdAt < STALE_AFTER_MS) continue;
      const remove = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: serviceHeaders(),
      });
      if (remove.ok) deleted += 1;
    }
    if (users.length < 100) break;
  }
  return deleted;
}

async function deleteDisposableUser(id: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: 'DELETE',
    headers: serviceHeaders(),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`could not delete the disposable user: ${response.status}`);
  }
}

/** A password strong enough for GoTrue and unique to this run. */
function disposablePassword(): string {
  return `e2e-${crypto.getRandomValues(new Uint8Array(18)).toBase64({ alphabet: 'base64url' })}`;
}

async function signInAtLogin(
  page: import('@playwright/test').Page,
  email: string,
  password: string
) {
  await page.goto(`/login?next=${encodeURIComponent('/account?tab=settings')}`);
  await page.locator('#auth-tab-password').click();
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^authenticate$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
  // The client router can update the pathname before supabase-js commits the
  // cookie; a server navigation in that window 307s back to `/login`. Ask the
  // jar and then the server, the same postcondition the admin helper uses.
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).some((cookie) => /^sb-.*-auth-token/.test(cookie.name)),
      { timeout: 15_000, message: 'the Supabase auth cookie was not committed' }
    )
    .toBe(true);
  await expect
    .poll(async () => new URL((await page.request.get('/account?tab=settings')).url()).pathname, {
      timeout: 15_000,
      message: 'the server did not accept the new session',
    })
    .not.toBe('/login');
}

/**
 * Enroll one authenticator through the dialog and stop at the recovery-code
 * sheet. Returns the secret, so a failure can be diagnosed from the log without
 * ever printing it.
 */
async function enrollFactor(page: import('@playwright/test').Page): Promise<string> {
  await page.getByRole('button', { name: /enable 2fa/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/scan this qr code/i)).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: /enter this key manually/i }).click();

  const grouped = await dialog.locator('p.font-mono').textContent();
  const secret = (grouped ?? '').replace(/\s/g, '');
  expect(secret.length).toBeGreaterThanOrEqual(16);

  // A code generated with a second left is a flaky failure that looks like a
  // product bug, so wait out the rollover instead of skipping.
  const remaining = msRemainingInStep();
  if (remaining < 5_000) await Bun.sleep(remaining + 1_000);
  await page.locator('#mfa-code').fill(await generateTotp(secret));
  await dialog.getByRole('button', { name: /verify & activate/i }).click();

  await expect(page.getByRole('button', { name: /i have saved these codes/i })).toBeVisible({
    timeout: 30_000,
  });
  return secret;
}

test.describe('MFA removal and re-enrollment', () => {
  test.skip(
    !ALLOW_WRITES || !SUPABASE_URL || !SERVICE_KEY,
    'set E2E_ALLOW_DB_WRITES=1 plus NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY to run against a disposable account'
  );
  test.setTimeout(180_000);

  test('enrolls, removes the only factor, and enrolls again', async ({ page }) => {
    const stale = await deleteStaleLifecycleUsers();
    if (stale > 0) console.log(`[e2e] removed ${stale} stale MFA lifecycle user(s)`);

    const email = `${EMAIL_PREFIX}${Date.now()}-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const password = disposablePassword();
    const userId = await createDisposableUser(email, password);

    try {
      await signInAtLogin(page, email, password);
      await expect(page.getByRole('heading', { name: /two-factor authentication/i })).toBeVisible({
        timeout: 30_000,
      });

      // ── First enrollment ────────────────────────────────────────────────
      const firstSecret = await enrollFactor(page);
      await page.getByRole('button', { name: /i have saved these codes/i }).click();
      await expect(page.getByText(/2fa is currently active/i)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: /remove phone/i })).toBeVisible();

      // ── Removal, through the two-step confirmation ──────────────────────
      await page.getByRole('button', { name: /remove phone/i }).click();
      await expect(page.getByText(/removing your only authenticator/i)).toBeVisible();
      await page.getByRole('button', { name: 'Remove', exact: true }).click();

      await expect(page.getByText('Authenticator removed.')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: /enable 2fa/i })).toBeVisible({
        timeout: 20_000,
      });

      // ── Re-enrollment after removal ─────────────────────────────────────
      const secondSecret = await enrollFactor(page);
      await page.getByRole('button', { name: /i have saved these codes/i }).click();
      await expect(page.getByText(/2fa is currently active/i)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: /remove phone/i })).toBeVisible();

      // The two enrollments must not have reused the same secret; a cached
      // enrollment response would make the second factor unverifiable in
      // practice while this test still passed.
      expect(secondSecret).not.toBe(firstSecret);
    } finally {
      // Cleanup must not replace the assertion that failed with a deletion
      // error; the next run removes anything this leaves behind.
      try {
        await deleteDisposableUser(userId);
      } catch (cleanupError) {
        console.error(`[e2e] could not delete disposable user ${userId}: ${cleanupError}`);
      }
    }
  });
});
