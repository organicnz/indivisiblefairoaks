import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  completeMfaChallenge,
  readAdminTotpSecret,
  signInWithPassword,
} from './helpers/admin-auth';

const TOTP_SECRET = readAdminTotpSecret();

/**
 * Browser coverage for the visual editor shell's keyboard model.
 *
 * The seeded account is a real MFA-enrolled admin, but the shell's two admin
 * responses are still mocked in the browser: the edit-context probe, and the
 * saved-document read that `documentReadRefusal()` gates inline editing on.
 * That keeps this test about native key delivery, focus movement, and the
 * tab/panel wiring instead of the shared project's current content rows. The
 * read answers with an empty document, which is enough to open the canvas. It
 * does not replace the server-side authorization tests.
 */
test.describe('visual editor shell', () => {
  test.beforeEach(() => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD || !TOTP_SECRET || !Bun.env.SUPABASE_SECRET_KEY,
      'set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD, E2E_ADMIN_TOTP_SECRET and SUPABASE_SECRET_KEY to run'
    );
  });

  test('editor-view tabs are keyboard operable and wired to their panels', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The shell is an admin surface: its context API requires AAL2 even though
    // `/` itself is public. Signing in alone leaves an AAL1 session, which the
    // API correctly answers with 403 and the fallback server action turns into
    // an MFA redirect. Step up first so the editor is exercised, not the gate.
    await signInWithPassword(page, '/');
    await page.goto('/auth/mfa?next=%2F');
    await page.waitForURL((url) => url.pathname === '/' || url.pathname === '/auth/mfa', {
      timeout: 20_000,
    });
    if (new URL(page.url()).pathname === '/auth/mfa') {
      await completeMfaChallenge(page, TOTP_SECRET as string);
    }

    await page.route('**/api/admin/edit-context**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ isAdmin: true, target: null }),
      })
    );

    // The saved-document read is the second server-side gate. It was added
    // after this spec was written, and without an answer here the shell stays
    // in its loading state and refuses every inline edit with a toast. A real
    // admin gets the `home` row; an empty one opens the same canvas, which is
    // all the keyboard assertions need.
    await page.route('**/api/visual-edit/content**', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              content: {
                id: 1,
                slug: 'home',
                title: 'Home',
                body: '',
                status: 'publish',
                featured_image: null,
                updated_at: new Date().toISOString(),
              },
            }),
          })
        : route.fallback()
    );

    await page.goto('/?visual-edit=1');

    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible();

    const tablist = sidebar.getByRole('tablist', { name: 'Editor views' });
    await expect(tablist).toBeVisible();
    await expect(tablist).toHaveAttribute('aria-orientation', 'horizontal');

    const studio = sidebar.getByRole('tab', { name: 'Studio' });
    const blocks = sidebar.getByRole('tab', { name: 'Blocks' });
    const library = sidebar.getByRole('tab', { name: 'Library' });

    await expect(blocks).toHaveAttribute('aria-selected', 'true');
    await expect(blocks).toHaveAttribute('tabindex', '0');
    await expect(studio).toHaveAttribute('tabindex', '-1');

    for (const [id, label] of [
      ['composer', 'Studio'],
      ['blocks', 'Blocks'],
      ['library', 'Library'],
    ] as const) {
      await expect(sidebar.getByRole('tab', { name: label })).toHaveAttribute(
        'aria-controls',
        `sidebar-tab-${id}`
      );
      const panel = page.locator(`#sidebar-tab-${id}`);
      await expect(panel).toHaveAttribute('role', 'tabpanel');
      await expect(panel).toHaveAttribute('aria-labelledby', `sidebar-tab-button-${id}`);
    }

    await blocks.focus();
    await expect(blocks).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(library).toHaveAttribute('aria-selected', 'true');
    await expect(library).toHaveAttribute('tabindex', '0');
    await expect(blocks).toHaveAttribute('tabindex', '-1');
    await expect(library).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(studio).toHaveAttribute('aria-selected', 'true');
    await expect(studio).toHaveAttribute('tabindex', '0');
    await expect(library).toHaveAttribute('tabindex', '-1');
    await expect(studio).toBeFocused();

    await page.keyboard.press('ArrowLeft');
    await expect(library).toHaveAttribute('aria-selected', 'true');
    await expect(library).toBeFocused();

    await page.keyboard.press('Home');
    await expect(studio).toHaveAttribute('aria-selected', 'true');
    await expect(studio).toBeFocused();

    await page.keyboard.press('End');
    await expect(library).toHaveAttribute('aria-selected', 'true');
    await expect(library).toBeFocused();

    // The inline context zone is a group, not a toolbar; only its nested
    // formatting strip is a toolbar. Open it from real page text, then cancel.
    await sidebar.getByRole('tab', { name: 'Blocks' }).click();
    await expect(blocks).toHaveAttribute('aria-selected', 'true');

    const missionParagraph = page
      .locator('main p')
      .filter({ hasText: 'The mission of the Fair Oaks-Carmichael chapter' })
      .first();
    await missionParagraph.click();

    const inlineGroup = sidebar.getByRole('group', {
      name: 'Direct in-place text editor controls',
    });
    await expect(inlineGroup).toBeVisible();
    await expect(inlineGroup.getByRole('toolbar', { name: 'Text formatting' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(inlineGroup).toHaveCount(0);
    await expect(missionParagraph).not.toHaveAttribute('contenteditable', 'true');

    const results = await new AxeBuilder({ page })
      .include('[data-testid="visual-edit-overlay"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? '')
    );
    expect(serious.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
});

/**
 * The shell must stay closed to a visitor with no admin context, even when the
 * URL explicitly asks for visual-edit mode. This is the negative half of the
 * browser coverage; it needs no seed and runs in every environment.
 */
test.describe('visual editor access gate', () => {
  test('does not render the editor without an admin context', async ({ page }) => {
    await page.goto('/?visual-edit=1');
    await expect(page.locator('header')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('visual-edit-overlay')).toHaveCount(0);
  });
});
