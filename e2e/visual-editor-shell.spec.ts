import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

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
  // The shell is an admin surface: its context API requires AAL2 even though
  // `/` itself is public. The seeded AAL2 session is written by the setup
  // project, so this spec does not repeat the password and TOTP handshake.
  test.use({ storageState: ADMIN_STORAGE_STATE });

  test.beforeEach(async () => {
    test.skip(
      (await Bun.file(GRANT_MARKER).exists()) || (await Bun.file(MFA_ENROLLMENT_MARKER).exists()),
      'seeded e2e-admin is incomplete — see the setup project output'
    );
  });

  test('editor-view tabs are keyboard operable and wired to their panels', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });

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
                body: '<p>Mock intro block</p><h2>Mock heading block</h2><ul><li>One</li></ul>',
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

    // The slash menu is the inline block-insert surface. Its labels come from
    // the shared definitions, so assert the rendered names rather than a
    // component-only mapping.
    await inlineGroup.getByRole('button', { name: 'Open Slash Commands' }).click();
    const slashMenu = page.getByRole('listbox', { name: 'Slash commands' });
    await expect(slashMenu).toBeVisible();
    await expect(slashMenu).toContainText('Paragraph Text');
    await expect(slashMenu).toContainText('Callout / Alert');
    await expect(slashMenu).toContainText('Bullet List');
    await expect(slashMenu).toContainText('Numbered Steps');
    await expect(slashMenu).toContainText('Divider');
    await page.keyboard.press('Escape');
    await expect(slashMenu).toHaveCount(0);

    // Leave the inline editor first: Ctrl/⌘ K belongs to the inline link
    // editor while a block has focus, and to the command palette otherwise.
    await page.keyboard.press('Escape');
    await expect(inlineGroup).toHaveCount(0);
    await expect(missionParagraph).not.toHaveAttribute('contenteditable', 'true');

    // The command palette's Add Block rows are generated from the same visual
    // order and definitions as the composer's Add menu.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Visual Editor Command Palette' });
    await expect(palette).toBeVisible();
    // The site search also listens for Command-K. While the visual editor is
    // mounted it must not open, or it becomes the topmost dialog and the
    // palette's input is unreachable behind an aria-hidden ancestor.
    await expect(
      page.locator('[role="dialog"]').filter({ hasText: 'Civic quick search' })
    ).toHaveCount(0);
    await expect(palette).toContainText('Add Block');
    await expect(palette).toContainText('Add Paragraph Text');
    await expect(palette).toContainText('Add Heading');
    await expect(palette).toContainText('Add Row / Columns');
    await palette.getByPlaceholder(/Search blocks/).fill('divider');
    await expect(palette).toContainText('Add Divider');
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);

    // The structure navigator renders definition labels, not raw type ids.
    await page.keyboard.press('Control+7');
    await expect(page.getByRole('heading', { name: 'Structure Navigator' })).toBeVisible();
    const navigatorItems = page.getByTestId('page-navigator-item');
    await expect(navigatorItems).toHaveCount(3);
    await expect(navigatorItems.nth(0)).toContainText('Mock intro block');
    await expect(navigatorItems.nth(0)).toContainText('Paragraph');
    await expect(navigatorItems.nth(1)).toContainText('Mock heading block');
    await expect(navigatorItems.nth(1)).toContainText('Heading');
    await page.keyboard.press('Control+7');
    await expect(page.getByRole('heading', { name: 'Structure Navigator' })).toHaveCount(0);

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
