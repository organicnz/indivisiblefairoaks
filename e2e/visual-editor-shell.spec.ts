import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

/** The saved document the shell reads while its admin routes are mocked. */
const MOCK_BODY = '<p>Mock intro block</p><h2>Mock heading block</h2><ul><li>One</li></ul>';

/**
 * The two admin reads the shell needs, mocked so the test never depends on the
 * shared project's current content rows.
 */
async function mockSavedDocument(page: Page): Promise<void> {
  await page.route('**/api/admin/edit-context**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ isAdmin: true, target: null }),
    })
  );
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
              body: MOCK_BODY,
              status: 'publish',
              featured_image: null,
              updated_at: new Date().toISOString(),
            },
          }),
        })
      : route.fallback()
  );
}

/**
 * Keep a paste test read-only.
 *
 * A dirty visual-editor document autosaves after 2.5 s, and the composer's
 * draft dirties it as soon as copy changes. Server actions are the only write
 * path the browser has, and Next marks them with a `next-action` header.
 * Aborting those keeps the draft local; the assertions never need a row.
 */
async function blockServerActionWrites(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.method() === 'POST' && request.headers()['next-action']) {
      return route.abort();
    }
    return route.continue();
  });
}

/** A genuine clipboard paste through the page, not a call to the converter. */
async function pasteClipboard(locator: Locator, html: string, text: string): Promise<boolean> {
  return locator.evaluate(
    (element, payload) => {
      const data = new DataTransfer();
      data.setData('text/html', payload.html);
      data.setData('text/plain', payload.text);
      const event = new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { html, text }
  );
}

/** Put a collapsed caret inside the first link that contains `needle`. */
async function placeCaretInsideLink(locator: Locator, needle: string): Promise<void> {
  await locator.evaluate((element, text) => {
    const anchor = [...element.querySelectorAll('a')].find((candidate) =>
      candidate.textContent?.includes(text)
    );
    const node = anchor?.firstChild;
    if (!node) throw new Error(`No link text ${text}`);
    const range = document.createRange();
    range.setStart(node, 2);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, needle);
}

/** Put the caret at the end of one editable region. */
async function placeCaretAtEnd(locator: Locator): Promise<void> {
  await locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
}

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

    // The saved-document read is the second server-side gate. It was added
    // after this spec was written, and without an answer here the shell stays
    // in its loading state and refuses every inline edit with a toast. A real
    // admin gets the `home` row; an empty one opens the same canvas, which is
    // all the keyboard assertions need.
    await mockSavedDocument(page);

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

  test('a real browser paste keeps the overlay and composer to safe inline runs', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await blockServerActionWrites(page);
    await mockSavedDocument(page);

    await page.goto('/?visual-edit=1');
    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible();

    const mission = page
      .locator('main p')
      .filter({ hasText: 'The mission of the Fair Oaks-Carmichael chapter' })
      .first();
    await expect(mission).toBeVisible();

    // Give the live paragraph a link so the next paste starts inside one. This
    // is page state, not the paste: the event below is the browser's own. The
    // marker keeps the locator stable after the copy changes; a text filter
    // would stop matching the moment the paragraph's words were replaced.
    await mission.evaluate((element) => {
      element.setAttribute('data-e2e-paste-target', 'overlay');
      element.innerHTML = 'Read <a href="/guide">the guide</a> now';
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    });
    const target = page.locator('[data-e2e-paste-target="overlay"]');
    await target.click();
    await expect(target).toHaveAttribute('contenteditable', 'true');

    await placeCaretInsideLink(target, 'the guide');
    const nested = {
      html:
        '<h2 style="font-size:40px" class="leak" onclick="steal()">Heading <b>bold</b></h2>' +
        '<p>Para <span style="color:red">styled</span> ' +
        '<a href="https://indivisible.org/events">events</a> ' +
        '<a href="javascript:alert(1)">bad</a></p>' +
        '<script>alert(1)</script>',
      text: 'Heading bold Para styled events bad',
    };
    expect(await pasteClipboard(target, nested.html, nested.text)).toBe(true);

    // The caret was inside the paragraph's link, so every pasted link becomes
    // its words: one anchor, and no block markup inside the paragraph.
    expect(await target.locator('a').count()).toBe(1);
    expect(await target.locator('a a').count()).toBe(0);
    await expect(target.locator('a')).toHaveAttribute('href', '/guide');
    const insideLink = await target.innerHTML();
    expect(insideLink).toContain('Heading <strong>bold</strong>');
    expect(insideLink).toContain('Para styled events bad');
    expect(insideLink).not.toContain('indivisible.org');
    expect(insideLink).not.toContain('javascript:');
    expect(insideLink).not.toContain('style=');
    expect(insideLink).not.toContain('class="leak"');
    expect(insideLink).not.toContain('<script');
    expect(await target.locator('h2, p, ul, li').count()).toBe(0);

    // The same event at the end of the paragraph is outside the link, so the
    // trusted destination survives and the other two do not.
    await placeCaretAtEnd(target);
    const blockPaste = {
      html:
        '<h2 class="leak">Second</h2>' +
        '<p>Visit <a href="https://indivisible.org/events">trusted</a> ' +
        '<a href="https://example.org/x">outside</a> ' +
        '<a href="javascript:alert(1)">bad</a></p>' +
        '<ul><li>One</li><li>Two</li></ul>' +
        '<script>alert(1)</script><style>p{display:none}</style>',
      text: 'Second Visit trusted outside bad One Two',
    };
    expect(await pasteClipboard(target, blockPaste.html, blockPaste.text)).toBe(true);

    const afterPaste = await target.innerHTML();
    expect(afterPaste).toContain('Second');
    expect(afterPaste).toContain('<a href="https://indivisible.org/events">trusted</a>');
    // `home.hero.mission` is a data point, so the overlay deliberately keeps
    // buttons and data points on one line: the block boundaries became spaces,
    // not <br>. The words and marks still survive in one html string.
    expect(afterPaste).toContain('One Two');
    expect(afterPaste).not.toContain('<br');
    expect(await target.locator('a').count()).toBe(2);
    expect(await target.locator('a a').count()).toBe(0);
    expect(await target.locator('h2, p, ul, li').count()).toBe(0);
    for (const dropped of [
      'style=',
      'class="leak"',
      '<script',
      '<style',
      'example.org',
      'javascript:',
    ]) {
      expect(afterPaste).not.toContain(dropped);
    }

    // The block the commit reads is still one paragraph with one inline run.
    expect(await target.evaluate((element) => element.tagName)).toBe('P');

    // Cancel restores the pre-edit markup and removes the paste listener.
    await page.keyboard.press('Escape');
    await expect(target).not.toHaveAttribute('contenteditable', 'true');
    expect(await target.innerHTML()).toBe('Read <a href="/guide">the guide</a> now');
    expect(await pasteClipboard(target, '<p>after</p>', 'after')).toBe(false);
    expect(await target.innerHTML()).toBe('Read <a href="/guide">the guide</a> now');

    // The composer's copy region is the second rich-text surface. The Blocks
    // tab owns the row that opens it on block #1.
    await sidebar.getByRole('tab', { name: 'Blocks' }).click();
    const composerButton = sidebar.locator('button[aria-label^="Visual Composer for "]').first();
    await expect(composerButton).toBeVisible();
    await composerButton.click();
    await expect(page.getByText('Visual Composer Inspector').first()).toBeVisible();

    const copy = page.locator('aside[role="dialog"] [contenteditable="true"]').first();
    await expect(copy).toBeVisible();
    await copy.evaluate((element) => {
      element.innerHTML = 'Read <a href="/guide">the guide</a> now';
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    });
    await placeCaretInsideLink(copy, 'the guide');
    expect(await pasteClipboard(copy, nested.html, nested.text)).toBe(true);

    expect(await copy.locator('a').count()).toBe(1);
    expect(await copy.locator('a a').count()).toBe(0);
    const copyInsideLink = await copy.innerHTML();
    expect(copyInsideLink).toContain('Heading <strong>bold</strong>');
    expect(copyInsideLink).toContain('Para styled events bad');
    expect(copyInsideLink).not.toContain('indivisible.org');
    expect(copyInsideLink).not.toContain('javascript:');
    expect(copyInsideLink).not.toContain('style=');

    await placeCaretAtEnd(copy);
    expect(await pasteClipboard(copy, blockPaste.html, blockPaste.text)).toBe(true);
    const copyAfter = await copy.innerHTML();
    expect(copyAfter).toContain('<a href="https://indivisible.org/events">trusted</a>');
    expect(copyAfter).toContain('One<br><br>Two');
    expect(await copy.locator('a').count()).toBe(2);
    expect(await copy.locator('a a').count()).toBe(0);
    expect(await copy.locator('h2, p, ul, li').count()).toBe(0);
    for (const dropped of [
      'style=',
      'class="leak"',
      '<script',
      '<style',
      'example.org',
      'javascript:',
    ]) {
      expect(copyAfter).not.toContain(dropped);
    }

    // The composer keeps one html string for the block; the copy region is
    // still one contentEditable, not a new block list.
    expect(await copy.evaluate((element) => element.tagName)).toBe('DIV');

    // Discard the draft so the mocked document is left as it was found.
    await sidebar.getByRole('button', { name: 'Cancel', exact: true }).last().click();
    await expect(page.getByText('Discard unsaved changes?')).toBeVisible();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(copy).toHaveCount(0);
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
