import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import {
  pasteClipboard,
  placeCaretAfterText,
  placeCaretAtEnd,
  placeCaretInsideLink,
  selectEditableText,
} from './helpers/clipboard';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';
import { blockVisualEditorServerActions, captureVisualEditSaves } from './helpers/visual-edit';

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

  test('the overlay sidebar picker paints above the sidebar and inserts at the caret', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await blockVisualEditorServerActions(page);
    await mockSavedDocument(page);

    await page.goto('/?visual-edit=1');
    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible();

    const mission = page
      .locator('main p')
      .filter({ hasText: 'The mission of the Fair Oaks-Carmichael chapter' })
      .first();
    await expect(mission).toBeVisible();
    await mission.click();
    await expect(mission).toHaveAttribute('contenteditable', 'true');

    await placeCaretAtEnd(mission);
    // A pointer gesture is what the region records; the search field will
    // take the live selection afterward.
    await mission.dispatchEvent('mouseup');
    await sidebar.getByRole('button', { name: 'Insert emoji' }).click();
    const picker = page.getByRole('dialog', { name: 'Emoji picker' });
    await expect(picker).toBeVisible();
    await expect(picker).toHaveCSS('z-index', '10040');

    // Hit-testing is the regression: below the sidebar layer the option would
    // paint under the sidebar and this click would never reach it.
    await picker.getByRole('button', { name: 'grinning face emoji', exact: true }).click();
    await expect(picker).toHaveCount(0);
    await expect(mission).toHaveText(/😀$/);
    await expect(mission).toBeFocused();

    // Escape cancels the inline draft instead of saving the emoji to the page.
    await page.keyboard.press('Escape');
    await expect(mission).not.toHaveAttribute('contenteditable', 'true');
  });

  test('a real browser paste keeps the overlay and composer to safe inline runs', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await blockVisualEditorServerActions(page);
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
    // The run landed inside the link that was already there, not beside it.
    await expect(target.locator('a[href="/guide"]')).toContainText('Heading');
    const insideLink = await target.innerHTML();
    expect(insideLink).toContain('Heading <strong>bold</strong>');
    expect(insideLink).toContain('Para styled events bad');
    expect(insideLink).not.toContain('indivisible.org');
    expect(insideLink).not.toContain('javascript:');
    expect(insideLink).not.toContain('style=');
    expect(insideLink).not.toContain('class="leak"');
    expect(insideLink).not.toContain('<script');
    expect(insideLink).not.toContain('onclick=');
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
    expect(afterPaste).toContain('outside bad');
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
      'onclick=',
    ]) {
      expect(afterPaste).not.toContain(dropped);
    }

    // The block the commit reads is still one paragraph with one inline run.
    // The jsdom suites pin the committed payload; this E2E pins the DOM shape
    // the payload is read from.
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
    await expect(copy.locator('a[href="/guide"]')).toContainText('Heading');
    const copyInsideLink = await copy.innerHTML();
    expect(copyInsideLink).toContain('Heading <strong>bold</strong>');
    expect(copyInsideLink).toContain('Para styled events bad');
    expect(copyInsideLink).not.toContain('indivisible.org');
    expect(copyInsideLink).not.toContain('javascript:');
    expect(copyInsideLink).not.toContain('style=');
    expect(copyInsideLink).not.toContain('class="leak"');
    expect(copyInsideLink).not.toContain('<script');
    expect(copyInsideLink).not.toContain('onclick=');

    await placeCaretAtEnd(copy);
    expect(await pasteClipboard(copy, blockPaste.html, blockPaste.text)).toBe(true);
    const copyAfter = await copy.innerHTML();
    expect(copyAfter).toContain('<a href="https://indivisible.org/events">trusted</a>');
    expect(copyAfter).toContain('outside bad');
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
      'onclick=',
    ]) {
      expect(copyAfter).not.toContain(dropped);
    }

    // The composer keeps one html string for the block; the copy region is
    // still one contentEditable, not a new block list. The jsdom suite pins
    // the onChange payload; this E2E pins the DOM shape it is read from.
    expect(await copy.evaluate((element) => element.tagName)).toBe('DIV');

    // Discard the draft so the mocked document is left as it was found.
    await sidebar.getByRole('button', { name: 'Cancel', exact: true }).last().click();
    await expect(page.getByText('Discard unsaved changes?')).toBeVisible();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(copy).toHaveCount(0);
  });

  test('the composer table studio keeps a formatted cell through the real save path', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await blockVisualEditorServerActions(page);

    /*
     * This test uses the real saved document, not `mockSavedDocument`: the
     * editor pairs blocks to the page's own sections, so a synthetic three-block
     * body would pair an inserted fourth block with a real section and the live
     * preview would paint into the wrong element. The read is real; only the
     * write is captured below.
     *
     * Autosave posts the serialized body to this endpoint. Capture the exact
     * payload instead of writing the shared row: the assertion below parses
     * what the app would have saved, which is the serializer, not the canvas.
     */
    const saves = await captureVisualEditSaves(page);

    await page.goto('/?visual-edit=1');
    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible();

    // Wait for the saved-document read: the library refuses a mutation before it.
    await sidebar.getByRole('tab', { name: 'Blocks' }).click();
    await expect(sidebar.locator('button[aria-label^="Visual Composer for "]').first()).toBeEnabled(
      { timeout: 20_000 }
    );

    // Insert a real table the way a writer does, from the element library.
    await sidebar.getByRole('tab', { name: 'Library' }).click();
    const library = page.locator('#sidebar-tab-library');
    await library.getByRole('button', { name: /Data Table Grid/ }).click();

    await expect(sidebar.getByRole('tab', { name: 'Studio' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const studio = page.locator('#sidebar-tab-composer');
    await expect(studio.getByText('Table Data Studio')).toBeVisible();

    const cellText = 'Community Rally';
    const typedText = 'Community Rally today';
    const neighbourText = 'Nov 2, 10:00 AM';
    const linkHref = '/news';

    const cell = studio.locator('[contenteditable="true"][aria-label="Row 1 Event"]');
    const neighbour = studio.locator('[contenteditable="true"][aria-label="Row 1 Date"]');
    await expect(cell).toHaveText(cellText);
    await expect(neighbour).toHaveText(neighbourText);

    // Tab walks to the next cell in the row and Shift+Tab returns.
    await cell.focus();
    await page.keyboard.press('Tab');
    const focusedCell = studio.locator('[contenteditable="true"]:focus');
    await expect(focusedCell).toHaveCount(1);
    await expect(focusedCell).toHaveAttribute('aria-label', 'Row 1 Date');
    await expect(studio.getByRole('toolbar', { name: 'Cell formatting' })).toHaveCount(1);
    await page.keyboard.press('Shift+Tab');
    await expect(studio.locator('[contenteditable="true"]:focus')).toHaveAttribute(
      'aria-label',
      'Row 1 Event'
    );

    // F10 reaches the cell toolbar directly; at the final cell a Tab without a
    // next cell leaves the editable in normal browser order without adding text.
    await page.keyboard.press('F10');
    await expect(
      studio.locator('[role="toolbar"][aria-label="Cell formatting"] button:focus')
    ).toHaveCount(1);
    const lastCell = studio.locator('[contenteditable="true"]').last();
    const lastCellText = await lastCell.textContent();
    await lastCell.focus();
    await page.keyboard.press('Tab');
    await expect(studio.locator('[contenteditable="true"]:focus')).toHaveCount(0);
    expect(await lastCell.textContent()).toBe(lastCellText);

    // The real keyboard path inside the composer studio.
    await selectEditableText(cell, cellText);
    await page.keyboard.press('Control+B');
    await page.keyboard.press('Control+I');
    await expect(cell.locator('strong')).toHaveText(cellText);
    await expect(cell.locator('em')).toHaveText(cellText);

    // Typing inside the bold/italic run must extend the marks, not flatten them.
    await placeCaretAfterText(cell, cellText);
    await page.keyboard.type(' today');
    await expect(cell.locator('strong')).toHaveText(typedText);
    await expect(cell.locator('em')).toHaveText(typedText);

    // A tab switch unmounts and rebuilds the studio from the draft. The marks
    // and the neighbour must come back, so this is not a one-render illusion.
    await sidebar.getByRole('tab', { name: 'Presets' }).click();
    await sidebar.getByRole('tab', { name: 'Content' }).click();
    await expect(cell.locator('strong')).toHaveText(typedText);
    await expect(cell.locator('em')).toHaveText(typedText);
    await expect(neighbour).toHaveText(neighbourText);

    // The cell's own toolbar opens the shared, validated link dialog.
    await selectEditableText(cell, typedText);
    await studio.getByRole('button', { name: 'Insert link' }).click();
    const linkDialog = page.getByRole('dialog', { name: 'Cell link' });
    await expect(linkDialog).toBeVisible();
    await linkDialog.getByLabel('URL').fill(linkHref);
    await linkDialog.getByRole('button', { name: 'Add link' }).click();
    await expect(linkDialog).toHaveCount(0);

    // The link is in the draft now, so a second remount has to restore all three.
    await sidebar.getByRole('tab', { name: 'Presets' }).click();
    await sidebar.getByRole('tab', { name: 'Content' }).click();
    await expect(cell.locator('strong')).toHaveText(typedText);
    await expect(cell.locator('em')).toHaveText(typedText);
    await expect(cell.locator(`a[href="${linkHref}"]`)).toHaveText(typedText);
    await expect(neighbour).toHaveText(neighbourText);

    // The mini preview is a rendered view of the composed table, not the edit
    // fields. Its marks and the neighbour must agree with the draft.
    const previewTable = studio.getByTestId('composer-preview-body');
    await expect(previewTable).toBeVisible();
    await expect(previewTable.locator('strong')).toHaveText(typedText);
    await expect(previewTable.locator('em')).toHaveText(typedText);
    await expect(previewTable.locator(`a[href="${linkHref}"]`)).toHaveText(typedText);
    await expect(previewTable.locator('td').nth(1)).toHaveText(neighbourText);

    // Commit the draft. This surface has no issue preview: the composer edits
    // the page document, so the autosave body is the saved view a reader gets.
    await studio.getByRole('button', { name: 'Save Block' }).click();
    await expect(studio.getByText('Table Data Studio')).toHaveCount(0);

    // Autosave serializes the whole document. Take the latest payload and parse
    // it, so the assertion covers the block model and the serializer, not the
    // live DOM, and a later save that flattened the marks cannot slip past.
    await expect
      .poll(() => saves.at(-1)?.includes(typedText) ?? false, { timeout: 15_000 })
      .toBe(true);
    const savedBody = saves.at(-1);
    if (!savedBody) throw new Error('No autosave body carried the formatted cell');
    const savedTable = await page.evaluate(
      ({ html, text }) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const table = [...doc.querySelectorAll('table')].find((element) =>
          element.textContent?.includes(text)
        );
        const cells = [...(table?.querySelectorAll('td') ?? [])];
        const cell = cells.find((element) => element.textContent?.includes(text));
        const anchor = cell?.querySelector('a');
        return {
          strong: cell?.querySelector('strong')?.textContent ?? null,
          em: cell?.querySelector('em')?.textContent ?? null,
          href: anchor?.getAttribute('href') ?? null,
          anchorText: anchor?.textContent ?? null,
          neighbour: cells[1]?.textContent ?? null,
        };
      },
      { html: savedBody, text: typedText }
    );
    expect(savedTable.strong).toBe(typedText);
    expect(savedTable.em).toBe(typedText);
    expect(savedTable.href).toBe(linkHref);
    expect(savedTable.anchorText).toBe(typedText);
    expect(savedTable.neighbour).toBe(neighbourText);
  });

  test('the composer callout is inserted, edited as rich text and previewed', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await blockVisualEditorServerActions(page);

    // Keep the shared home row read-only while still capturing the serializer.
    const saves = await captureVisualEditSaves(page);

    await page.goto('/?visual-edit=1');
    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible();

    // The library refuses a mutation before the saved-document read lands.
    await sidebar.getByRole('tab', { name: 'Blocks' }).click();
    await expect(sidebar.locator('button[aria-label^="Visual Composer for "]').first()).toBeEnabled(
      { timeout: 20_000 }
    );

    await sidebar.getByRole('tab', { name: 'Library' }).click();
    const library = page.locator('#sidebar-tab-library');
    await library.getByRole('button', { name: /Info Callout Box/ }).click();

    await expect(sidebar.getByRole('tab', { name: 'Studio' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const studio = page.locator('#sidebar-tab-composer');
    await expect(studio.getByText('Callout Tone')).toBeVisible();

    const editor = studio.getByRole('textbox', { name: 'Callout Text' });
    await expect(editor).toContainText('Important Update:');
    const markedText = 'Our next general meeting';

    // The keyboard model must format inside the callout like any rich block.
    await selectEditableText(editor, markedText);
    await page.keyboard.press('Control+B');
    await page.keyboard.press('Control+I');
    await expect(editor.locator('strong', { hasText: markedText })).toHaveText(markedText);
    await expect(editor.locator('em', { hasText: markedText })).toHaveText(markedText);

    // The format strip's link dialog writes the shared trusted anchor.
    await selectEditableText(editor, markedText);
    await studio.getByRole('button', { name: 'Insert link' }).click();
    const linkDialog = page.getByRole('dialog', { name: 'Insert link' });
    await expect(linkDialog).toBeVisible();
    const urlInput = linkDialog.getByLabel('Link URL');
    await urlInput.fill('/news');
    await expect(urlInput).toHaveValue('/news');
    await linkDialog.getByRole('button', { name: 'Insert link' }).click();
    await expect(linkDialog).toHaveCount(0);

    // A tab switch rebuilds the inspector from the draft, not from one render.
    await sidebar.getByRole('tab', { name: 'Presets' }).click();
    await sidebar.getByRole('tab', { name: 'Content' }).click();
    await expect(editor.locator('strong', { hasText: markedText })).toHaveText(markedText);
    await expect(editor.locator('em', { hasText: markedText })).toHaveText(markedText);
    await expect(editor.locator('a[href="/news"]')).toHaveText(markedText);

    // The mini preview draws the marks, not the stored tags.
    const preview = studio.getByTestId('composer-preview-body');
    await expect(preview).toBeVisible();
    await expect(preview.locator('strong', { hasText: markedText })).toHaveText(markedText);
    await expect(preview.locator('em', { hasText: markedText })).toHaveText(markedText);
    await expect(preview.locator('a[href="/news"]')).toHaveText(markedText);

    // Tone is part of the callout block; the saved class must agree.
    const warningTone = studio.getByRole('button', { name: 'warning' });
    await warningTone.click();
    await expect(warningTone).toHaveAttribute('aria-pressed', 'true');

    await studio.getByRole('button', { name: 'Save Block' }).click();
    await expect(studio.getByText('Callout Tone')).toHaveCount(0);

    await expect
      .poll(() => saves.at(-1)?.includes(markedText) ?? false, { timeout: 15_000 })
      .toBe(true);
    const savedBody = saves.at(-1);
    if (!savedBody) throw new Error('No autosave body carried the callout');
    const savedCallout = await page.evaluate(
      ({ html, text }) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const callout = [...doc.querySelectorAll('.cw-callout')].find((element) =>
          element.textContent?.includes(text)
        );
        const anchor = callout?.querySelector('a');
        return {
          toneClass: callout?.className ?? null,
          strong:
            [...(callout?.querySelectorAll('strong') ?? [])].find(
              (element) => element.textContent === text
            )?.textContent ?? null,
          em:
            [...(callout?.querySelectorAll('em') ?? [])].find(
              (element) => element.textContent === text
            )?.textContent ?? null,
          href: anchor?.getAttribute('href') ?? null,
          anchorText: anchor?.textContent ?? null,
        };
      },
      { html: savedBody, text: markedText }
    );
    expect(savedCallout.toneClass).toContain('cw-callout--warning');
    expect(savedCallout.strong).toBe(markedText);
    expect(savedCallout.em).toBe(markedText);
    expect(savedCallout.href).toBe('/news');
    expect(savedCallout.anchorText).toBe(markedText);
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
