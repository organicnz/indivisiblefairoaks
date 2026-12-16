import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { pasteClipboard, placeCaretAtEnd, selectEditableText } from './helpers/clipboard';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';
import { firstActionArgument, fulfillEditorSave } from './helpers/editor-save';

/**
 * Authenticated admin coverage. Seeded once per run through the site's own
 * password sign-in and TOTP challenge, then every admin surface asserts on the
 * rendered page instead of the login redirect.
 *
 * Requires E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD for an admin with a verified
 * TOTP factor on the target Supabase project, plus E2E_ADMIN_TOTP_SECRET so the
 * setup project can answer the challenge. Without them, or with a seed that the
 * admin gate redirects to enrollment, the whole suite skips — admin browser
 * coverage stays opt-in, and nothing in the gate silently weakens.
 */

/** The editable inside the nth paragraph block on a content editor page. */
const CONTENT_EDITABLE = 'li[data-block-type="paragraph"] [contenteditable="true"]';
/**
 * Opt-in for the one test that writes data.
 *
 * Staging and production share one Supabase project, so a test that creates and
 * deletes a `crm_contacts` row is writing to the real constituent directory. A
 * failure between create and delete leaves an `e2e-directory-*@example.com` row
 * behind. `isE2EMode()` stops sends, but nothing stops writes — so the write
 * test needs its own explicit switch, separate from the credentials that let the
 * read-only tests run. Set `E2E_ALLOW_DB_WRITES=1` only against a project where
 * that row is acceptable.
 */
const ALLOW_DB_WRITES = Bun.env.E2E_ALLOW_DB_WRITES === '1';

/** Select the first occurrence of `needle` in a paragraph block's editable. */
async function selectBlockText(page: Page, blockIndex: number, needle: string): Promise<void> {
  await selectEditableText(page.locator(CONTENT_EDITABLE).nth(blockIndex), needle);
}

/** Select from the start of one text node through the end of another. */
async function selectAcrossBlockText(
  page: Page,
  blockIndex: number,
  startNeedle: string,
  endNeedle: string
): Promise<void> {
  await page
    .locator(CONTENT_EDITABLE)
    .nth(blockIndex)
    .evaluate(
      (element, needles) => {
        const host = element as HTMLElement;
        host.focus();
        const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
        const nodes: Text[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.nodeType === Node.TEXT_NODE) nodes.push(node as Text);
        }
        const start = nodes.find((node) => node.data.includes(needles.start));
        const end = nodes.find((node) => node.data.includes(needles.end));
        if (!start || !end) {
          throw new Error(`No text range ${needles.start}..${needles.end}`);
        }
        const range = document.createRange();
        range.setStart(start, start.data.indexOf(needles.start));
        range.setEnd(end, end.data.indexOf(needles.end) + needles.end.length);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      },
      { start: startNeedle, end: endNeedle }
    );
}

/** Select text inside one bullet of the first list block. */
async function selectListItemText(page: Page, itemIndex: number, needle: string): Promise<void> {
  await selectEditableText(
    page.locator('li[data-block-type="bulletList"] .cw-list > li').nth(itemIndex),
    needle
  );
}

/** A selection that starts in the first paragraph and ends in the second. */
async function selectAcrossBlocks(page: Page): Promise<void> {
  await page.evaluate(() => {
    const editors = [
      ...document.querySelectorAll<HTMLElement>(
        'li[data-block-type="paragraph"] [contenteditable="true"]'
      ),
    ];
    const [first, second] = editors;
    if (!first || !second) throw new Error('two paragraph blocks are required');
    const start = first.firstChild;
    const end = second.firstChild;
    if (!(start instanceof Text) || !(end instanceof Text)) {
      throw new Error('plain text blocks are required');
    }
    const range = document.createRange();
    range.setStart(start, 0);
    range.setEnd(end, end.data.length);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
}

test.describe('admin surfaces with a seeded session', () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD || !Bun.env.SUPABASE_SECRET_KEY,
    'set E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD and SUPABASE_SECRET_KEY to run'
  );

  // The setup project skips (rather than failing) when the seed lacks the
  // profiles grant, so the suite must skip too instead of failing on the
  // missing storage file. Runtime check, not load-time: workers load this
  // file before the setup project finishes.
  test.beforeEach(async () => {
    test.skip(
      (await Bun.file(GRANT_MARKER).exists()) || (await Bun.file(MFA_ENROLLMENT_MARKER).exists()),
      'seeded e2e-admin is missing the profiles grant, a verified TOTP factor or its secret — see the setup project output'
    );
  });

  /*
   * No beforeAll sign-in here. The session is written by e2e/auth.setup.ts
   * (the `setup` project in playwright.config.ts), because a beforeAll that
   * writes the file its own describe consumes via test.use cannot bootstrap:
   * when the file does not exist yet, fixture setup fails first and the
   * in-flight hook is cancelled silently, so every test reports a
   * storage-state ENOENT instead of whatever actually went wrong. The setup
   * project has no test.use, so its failures display as themselves.
   */
  test.use({ storageState: ADMIN_STORAGE_STATE });

  test('constituent directory renders for an admin', async ({ page }) => {
    await page.goto('/admin/crm');
    await expect(page).toHaveURL(/\/admin\/crm/);
    await expect(page.locator('body')).toContainText(/constituent directory/i);
  });

  test('broadcast composer renders for an admin', async ({ page }) => {
    await page.goto('/admin/crm/broadcasts');
    await expect(page).toHaveURL(/\/admin\/crm\/broadcasts/);
    await expect(page.locator('body')).toContainText(/campaign broadcasts/i);
  });

  /**
   * The one mutation every CRM surface is built on, driven through the editor
   * modal in a browser.
   *
   * `crm.test.ts` and `crm-mutations.test.ts` cover `saveCRMContact` against a
   * mocked client, which cannot see the two things that make the optimistic
   * concurrency guard work: that the modal actually sends the version it was
   * opened with, and that it adopts the version the response returns rather than
   * the one it arrived with. A regression in either is invisible to every unit
   * test here — the guard would simply never fire, or would fire against itself.
   *
   * Deleted at the end, so a re-run does not collide with the previous run's row
   * — the editor's own delete goes through `ConfirmAction`, so it is driven the
   * same way a person would.
   */
  test('a constituent can be created, edited and reloaded', async ({ page }) => {
    test.skip(
      !ALLOW_DB_WRITES,
      'writes a real crm_contacts row — set E2E_ALLOW_DB_WRITES=1 to run (see the note above)'
    );
    const stamp = `${Date.now()}`;
    const email = `e2e-directory-${stamp}@example.com`;

    await page.goto('/admin/crm');
    await page.getByRole('button', { name: /add constituent/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('#email').fill(email);
    await dialog.locator('#first_name').fill('E2E');
    await dialog.locator('#last_name').fill('Directory');
    await dialog.getByRole('button', { name: 'Create Constituent' }).click();

    // Landed in the table, addressed by the email rather than by row position —
    // a filter the suite set up could shift rows underneath an index.
    const row = page.getByRole('row').filter({ hasText: email });
    await expect(row).toBeVisible({ timeout: 15_000 });

    // Edit it and prove the write survived a reload, which is the property a
    // mocked client cannot demonstrate.
    await row.getByRole('button', { name: /^edit /i }).click();
    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible();
    await editDialog.locator('#city').fill('Carmichael');
    await editDialog.getByRole('button', { name: 'Save Changes' }).click();

    await page.reload();
    const reloaded = page.getByRole('row').filter({ hasText: email });
    await expect(reloaded).toBeVisible({ timeout: 15_000 });
    await expect(reloaded).toContainText('Carmichael');

    // Clean up. The delete lives on the constituent's own profile page, and goes
    // through `ConfirmAction` — so it is driven the same way a person would,
    // which is also what keeps the destructive path covered.
    await reloaded.getByRole('link', { name: /view 360/i }).click();
    await page.waitForURL(/\/admin\/crm\/[0-9a-f-]{36}$/i, { timeout: 15_000 });

    // The idle control is named for the person; the confirm step is the bare verb.
    await page.getByRole('button', { name: /^delete e2e directory$/i }).click();
    await page.getByRole('button', { name: /^delete$/i }).click();
    await expect(page.getByText(/deleted/i).first()).toBeVisible({ timeout: 15_000 });
  });

  /**
   * The directory's count and its keyboard-scrollable table.
   *
   * Both were broken in the same way: the count said one thing above the table
   * and another below it, and the table could not be scrolled sideways by a
   * keyboard user at all because `overflow-x-auto` is no longer focusable by
   * default. The focusable scroll region is the part a unit test cannot check.
   */
  test('the directory table is reachable and reports one consistent count', async ({ page }) => {
    await page.goto('/admin/crm');

    const table = page.getByRole('region', { name: /constituent directory/i });
    await expect(table).toBeVisible();

    // Focusable, and named — a bare `tabIndex` on a non-interactive element is a
    // focus trap with nothing to do.
    await expect(table).toHaveAttribute('tabindex', '0');

    // Exactly one readout, and it names a total rather than a page size.
    await expect(page.getByText(/Showing .* of .* constituents/i)).toHaveCount(1);
  });

  test('blog and news post editor renders its shared block surface', async ({ page }) => {
    await page.goto('/admin/content');
    await expect(page).toHaveURL(/\/admin\/content/);
    await expect(page.locator('body')).not.toContainText('Sign in');

    await page.goto('/admin/content/new?type=post');
    await expect(page).toHaveURL(/\/admin\/content\/new/);
    await expect(page.getByPlaceholder('Post title')).toBeVisible({ timeout: 20_000 });

    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    await expect(blocks).toBeVisible();
    const first = blocks.locator('li[data-block-type="paragraph"]').first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });

    // The post editor uses the same generated block menu as pages and
    // bulletins; the labels come from the shared definitions.
    await editable.click();
    await page.keyboard.type('/');
    const menu = page.getByRole('dialog', { name: 'Insert block' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('listbox', { name: 'Block types' })).toContainText('Table');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('the admin content list keeps filters in one URL contract across a reload', async ({
    page,
  }) => {
    await page.goto('/admin/content');
    await expect(page).toHaveURL(/\/admin\/content$/);

    await page.getByLabel('Search pages').fill('  meeting  ');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page).toHaveURL(/\/admin\/content\?q=meeting$/);

    await page.getByLabel('Filter by status').selectOption('draft');
    await expect(page).toHaveURL(/\/admin\/content\?status=draft&q=meeting$/);

    await page.getByLabel('Hide unreachable').click();
    await expect(page).toHaveURL(/\/admin\/content\?status=draft&q=meeting&hide=unreachable$/);

    await page.reload();
    await expect(page.getByLabel('Search pages')).toHaveValue('meeting');
    await expect(page.getByLabel('Filter by status')).toHaveValue('draft');
    await expect(page.getByLabel('Hide unreachable')).toBeChecked();

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(/\/admin\/content$/);
  });

  test('a blog/news post edits and saves through the shared editor composition', async ({
    page,
  }) => {
    // Find a real content id for the synthetic save response, so the editor's
    // post-save redirect lands on a readable row instead of writing one.
    await page.goto('/admin/content');
    const rowHrefs = await page
      .locator('a[href^="/admin/content/"]')
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute('href'))
          .filter((href): href is string => /^\/admin\/content\/\d+$/.test(href ?? ''))
      );
    const existingHref = rowHrefs[0];
    if (!existingHref) throw new Error('the seeded content list has no editable row');
    const existingId = Number(existingHref.split('/').pop());
    expect(existingId).toBeGreaterThan(0);

    await page.goto('/admin/content/new?type=post');
    const title = `Shared composition post ${Date.now().toString(36)}`;
    await page.getByPlaceholder('Post title').fill(title);

    // The header, workspace, preview controller and block field are the same
    // shared composition the bulletin modal consumes, not a per-surface shell.
    await expect(page.locator('[data-editor-workspace]')).toBeVisible();
    await expect(page.locator('[data-editor-composition="header"]')).toHaveAttribute(
      'data-editor-preview-mode',
      'none'
    );
    await expect(page.locator('[data-editor-document-field="post"]')).toBeVisible();
    const actionBar = page.locator('[data-editor-action-bar="header"]');
    await expect(actionBar).toBeVisible();
    await expect(actionBar).toHaveAttribute('data-editor-action-activity', 'idle');
    await expect(actionBar.getByRole('status')).toContainText('Unsaved changes');

    // A brand-new unsaved post keeps the prior control set: no preview yet.
    await expect(page.locator('[data-editor-preview-trigger]')).toHaveCount(0);

    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const editable = blocks
      .locator('li[data-block-type="paragraph"] [contenteditable="true"]')
      .first();
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('Edited from the shared workspace.');
    await expect(page.getByText(/[1-9]\d* words/)).toBeVisible({ timeout: 10_000 });

    // Undo/redo from the shared header action bar addresses the document, not
    // the browser's native editable history.
    const undo = actionBar.getByRole('button', { name: 'Undo', exact: true });
    const redo = actionBar.getByRole('button', { name: 'Redo', exact: true });
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(editable).not.toContainText('Edited from the shared workspace.');
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(editable).toContainText('Edited from the shared workspace.');

    // The response is fulfilled in the browser so the shared suite never writes
    // the shared Supabase project; the editor still runs its real save path.
    // Holding the response lets the browser assert the shared action bar's
    // saving activity state before the synthetic success lands.
    let releaseSave: () => void = () => {};
    const heldSave = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const writes = await fulfillEditorSave(page, {
      match: (payload) => payload.includes('"type":"post"') && payload.includes('"title"'),
      beforeResponse: () => heldSave,
      result: () => ({
        success: true,
        data: {
          id: existingId,
          updatedAt: new Date().toISOString(),
          publishedAt: null,
        },
      }),
    });

    const saveButton = actionBar.getByRole('button', { name: 'Save', exact: true });
    await saveButton.click();
    await expect(actionBar).toHaveAttribute('data-editor-action-activity', 'saving');
    await expect(actionBar.getByRole('status')).toContainText('Saving…');
    await expect(saveButton).toBeDisabled();
    await expect(saveButton.locator('.animate-spin')).toHaveCount(1);
    await expect(actionBar.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
    releaseSave();

    await expect(page.getByText('Draft saved').first()).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`/admin/content/${existingId}$`), {
      timeout: 30_000,
    });
    const savedComposition = page
      .locator('[data-editor-composition="header"]')
      .filter({ hasText: 'All changes saved' });
    await expect(savedComposition).toHaveAttribute('data-editor-preview-mode', 'dialog');
    await expect(
      page.locator('[data-editor-action-bar="header"]').filter({ hasText: 'All changes saved' })
    ).toHaveAttribute('data-editor-action-activity', 'idle');

    // The shared composition owns the preview trigger, open state and close
    // state for the post editor's modal presentation on a saved row.
    const previewTrigger = savedComposition.locator('[data-editor-preview-trigger="dialog"]');
    await expect(previewTrigger).toBeVisible();
    await previewTrigger.click();
    const previewDialog = page.getByRole('dialog').filter({ hasText: 'Draft preview' });
    await expect(previewDialog).toBeVisible();
    await previewDialog.getByRole('button', { name: 'Close preview' }).click();
    await expect(previewDialog).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain(title);
    expect(writes[0]).toContain('Edited from the shared workspace.');
  });

  test('a blog/news post formats from shared shortcuts and undoes each step', async ({ page }) => {
    await page.goto('/admin/content/new?type=post');
    await expect(page.getByPlaceholder('Post title')).toBeVisible({ timeout: 20_000 });

    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const editable = blocks
      .locator('li[data-block-type="paragraph"] [contenteditable="true"]')
      .first();
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('Civic action');

    // The four rich surfaces share one shortcut rule; block paragraphs use the
    // shared Range engine, not the browser's native bold/italic tags. Pressing
    // a chord before the typing debounce lands must still keep its mark.
    await selectEditableText(editable, 'Civic');
    await page.keyboard.press('Control+b');
    await expect(editable.locator('strong')).toHaveText('Civic');
    await page.keyboard.press('Control+i');
    await expect(editable.locator('em')).toHaveText('Civic');
    await page.keyboard.press('Control+u');
    await expect(editable.locator('u')).toHaveText('Civic');
    await expect(editable.locator('b')).toHaveCount(0);
    await page.waitForTimeout(250);

    // Every chord is its own history step, so undo removes only underline and
    // redo puts it back without touching the earlier marks.
    await page.keyboard.press('Control+z');
    await expect(editable.locator('u')).toHaveCount(0);
    await expect(editable.locator('strong')).toHaveText('Civic');
    await expect(editable.locator('em')).toHaveText('Civic');
    await page.keyboard.press('Control+Shift+z');
    await expect(editable.locator('u')).toHaveText('Civic');
  });

  test('a blog/news row starter edits the row through the shared studio', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/admin/content/new?type=post');
    await expect(page.getByPlaceholder('Post title')).toBeVisible({ timeout: 20_000 });

    // A new post is transient: the starter and row edits stay in the browser,
    // so this browser test never writes to the shared content table.
    const starter = page.getByRole('button', { name: 'Two-Column Row', exact: true });
    await starter.click();

    const dialog = page.getByRole('dialog', { name: 'Edit row' });
    await expect(dialog).toBeVisible();
    const canvas = dialog.getByTestId('row-editor-canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas.getByTestId('row-column-0')).toBeVisible();
    await expect(canvas.getByTestId('row-column-1')).toBeVisible();
    await expect(canvas.getByTestId('row-column-2')).toHaveCount(0);

    // The shared modal moves focus into the row studio.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const modal = document.querySelector('[data-testid="admin-row-editor"]');
          return Boolean(modal && document.activeElement && modal.contains(document.activeElement));
        })
      )
      .toBe(true);

    // Add a third column and a heading leaf through the same controls the
    // composer uses.
    await canvas.getByRole('button', { name: 'Add column' }).click();
    await expect(canvas.getByTestId('row-column-2')).toBeVisible();
    await canvas
      .getByTestId('row-column-0')
      .getByRole('combobox', { name: 'Add a block to column 1' })
      .selectOption('heading');
    await expect(canvas.getByTestId('row-block-0-0')).toContainText('New Section Heading');

    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    const rowCard = page.locator('[data-block-type="row"]').last();
    await expect(rowCard).toContainText('Row · 3 columns');
    await expect(rowCard).toContainText('New Section Heading');
    await expect(
      rowCard.getByRole('button', { name: 'Edit row with 3 columns', exact: true })
    ).toBeVisible();
  });

  test('a table cell keeps inline marks and a link through a browser edit', async ({ page }) => {
    await page.goto('/admin/content/new?type=post');
    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const paragraph = blocks
      .locator('li[data-block-type="paragraph"]')
      .first()
      .locator('[contenteditable="true"]');
    await expect(paragraph).toBeVisible({ timeout: 20_000 });
    await paragraph.click();

    // Paste a table through the real clipboard path, so the block model holds a
    // table and nothing is written to the server.
    expect(
      await pasteClipboard(
        paragraph,
        '<table><tr><th>Name</th><th>Notes</th></tr>' +
          '<tr><td>Erin</td><td>first</td></tr></table>',
        'Name Notes\nErin first'
      )
    ).toBe(true);

    const tableBlock = blocks.locator('li[data-block-type="table"]').first();
    await expect(tableBlock).toBeVisible();
    const cell = tableBlock.locator('[contenteditable="true"][aria-label="Row 1 column 1"]');
    const neighbour = tableBlock.locator('[contenteditable="true"][aria-label="Row 1 column 2"]');
    await expect(cell).toHaveText('Erin');

    // The real keyboard path: select the word and apply underline, bold and
    // italic. Every shared chord runs through the Range engine, never native
    // editing; the cell can serialize all of them.
    await selectEditableText(cell, 'Erin');
    await page.keyboard.press('Control+U');
    await expect(cell.locator('u')).toHaveText('Erin');
    await page.keyboard.press('Control+B');
    await page.keyboard.press('Control+I');
    await expect(cell.locator('strong')).toHaveText('Erin');
    await expect(cell.locator('em')).toHaveText('Erin');

    // The reported bug was typing in a cell that already had formatting. Put
    // the caret inside the bold run, type, and check the mark is still there.
    await cell.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node && !node.textContent?.includes('Erin')) node = walker.nextNode();
      if (!node) throw new Error('No Erin text in the cell');
      const offset = (node.textContent?.indexOf('Erin') ?? 0) + 'Erin'.length;
      const range = document.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    await page.keyboard.type(' B.');
    await expect(cell.locator('strong')).toHaveText('Erin B.');
    await expect(cell.locator('em')).toHaveText('Erin B.');

    // The shared link chord opens the cell's validated link dialog.
    await selectEditableText(cell, 'Erin B.');
    await page.keyboard.press('Control+K');
    const dialog = page.getByRole('dialog', { name: 'Cell link' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('URL').fill('/news');
    await dialog.getByRole('button', { name: 'Add link' }).click();
    await expect(dialog).toHaveCount(0);

    // All the marks live in the one cell, in any nesting order.
    await expect(cell.locator('strong')).toHaveText('Erin B.');
    await expect(cell.locator('em')).toHaveText('Erin B.');
    await expect(cell.locator('a[href="/news"]')).toHaveText('Erin B.');
    // The neighbouring cell is still its own value.
    await expect(neighbour).toHaveText('first');

    // Leaving the cell keeps the formatted value, which is what autosave reads.
    await cell.press('Escape');
    await expect(cell.locator('strong')).toHaveText('Erin B.');
    await expect(cell.locator('a[href="/news"]')).toHaveText('Erin B.');
  });

  test('a bulletin issue preview keeps a formatted table cell from the live draft', async ({
    page,
  }) => {
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    const issue = dialog.getByRole('list', { name: 'Full issue content blocks' });
    const paragraph = issue
      .locator('li[data-block-type="paragraph"]')
      .first()
      .locator('[contenteditable="true"]');
    await expect(paragraph).toBeVisible({ timeout: 20_000 });
    await paragraph.click();

    expect(
      await pasteClipboard(
        paragraph,
        '<table><tr><th>Name</th><th>Notes</th></tr>' +
          '<tr><td>Erin</td><td>first</td></tr></table>',
        'Name Notes\nErin first'
      )
    ).toBe(true);

    const tableBlock = issue.locator('li[data-block-type="table"]').first();
    const cell = tableBlock.locator('[contenteditable="true"][aria-label="Row 1 column 1"]');
    await expect(cell).toHaveText('Erin');

    await selectEditableText(cell, 'Erin');
    await page.keyboard.press('Control+B');
    await page.keyboard.press('Control+I');
    await selectEditableText(cell, 'Erin');
    await tableBlock.getByRole('button', { name: 'Insert link' }).click();
    const linkDialog = page.getByRole('dialog', { name: 'Cell link' });
    await linkDialog.getByLabel('URL').fill('/news');
    await linkDialog.getByRole('button', { name: 'Add link' }).click();
    await expect(linkDialog).toHaveCount(0);

    // Escape leaves the cell layer, from the editable and from its formatting
    // toolbar, never closing or prompting to discard the bulletin.
    await cell.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alertdialog')).toHaveCount(0);

    await cell.click();
    const bold = tableBlock.getByRole('button', { name: 'Bold', exact: true });
    await expect(bold).toBeVisible();
    await bold.focus();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alertdialog')).toHaveCount(0);

    // The issue preview renders the same serialized body the reader gets, so
    // this proves the marks survive the block model, not only the edit DOM.
    await dialog.getByTestId('newsletter-preview-issue').click();
    const panel = dialog.getByTestId('newsletter-issue-body');
    await expect(panel).toBeVisible();
    // The preview uses the same shared reader surface as the public issue, so
    // the serialized block model is what renders here, not a private preview.
    const savedTable = panel.locator('.cw.site-copy table').first();
    await expect(savedTable).toBeVisible();
    await expect(savedTable.locator('strong')).toHaveText('Erin');
    await expect(savedTable.locator('em')).toHaveText('Erin');
    await expect(savedTable.locator('a[href="/news"]')).toHaveText('Erin');
    await expect(savedTable.locator('td').nth(1)).toHaveText('first');
  });

  test('a bulletin edits and saves through the shared editor composition', async ({ page }) => {
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const title = `Shared composition bulletin ${Date.now().toString(36)}`;
    await dialog.getByLabel('Bulletin title').fill(title);
    await dialog.getByLabel('Issue / date label').fill('December 2026');
    await dialog
      .getByLabel('Summary / overview')
      .fill('A bulletin that saves through the shared composition.');

    await expect(dialog.locator('[data-editor-workspace]')).toBeVisible();
    await expect(dialog.locator('[data-editor-composition="footer"]')).toHaveAttribute(
      'data-editor-preview-mode',
      'rail'
    );
    await expect(dialog.locator('[data-editor-document-field="newsletter"]')).toBeVisible();
    const actionBar = dialog.locator('[data-editor-action-bar="footer"]');
    await expect(actionBar).toBeVisible();
    await expect(actionBar).toHaveAttribute('data-editor-action-activity', 'idle');
    await expect(dialog.getByTestId('draft-recovery-notice')).toHaveCount(0);

    // The shared composition renders the rail preview without a dialog
    // trigger, and the preview is a full-height rail, not a content-height
    // card floating in a taller grid row.
    await expect(dialog.locator('[data-editor-preview-trigger]')).toHaveCount(0);
    const previewRail = dialog.locator('[data-editor-workspace-rail]');
    const preview = dialog.getByLabel('Public archive preview');
    await expect(preview).toContainText(title);
    const [railBox, previewBox] = await Promise.all([
      previewRail.boundingBox(),
      preview.boundingBox(),
    ]);
    expect(Math.abs((railBox?.height ?? 0) - (previewBox?.height ?? 0))).toBeLessThanOrEqual(1);

    const issue = dialog.getByRole('list', { name: 'Full issue content blocks' });
    const editable = issue
      .locator('li[data-block-type="paragraph"]')
      .first()
      .locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('Edited from the shared workspace.');
    await expect(dialog.getByText(/[1-9]\d*\/100000 chars/)).toBeVisible({ timeout: 10_000 });
    await expect(actionBar.getByRole('status')).toContainText('Unsaved changes');

    // Footer undo/redo is part of the shared action bar and addresses the
    // bulletin draft, not the browser's native editable history.
    const undo = actionBar.getByRole('button', { name: 'Undo last bulletin change' });
    const redo = actionBar.getByRole('button', { name: 'Redo last undone bulletin change' });
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(editable).not.toContainText('Edited from the shared workspace.');
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(editable).toContainText('Edited from the shared workspace.');
    await expect(actionBar.getByRole('status')).toContainText('Unsaved changes');
    await expect(actionBar).toHaveAttribute('data-editor-action-activity', 'idle');

    // Let the read-only link check reach the real server, but fulfill the
    // bulletin save itself so the shared database is never written. This still
    // runs the real footer submit, session baseline update, close and toast.
    // Holding the response lets the browser assert the shared footer action
    // bar's saving activity state before the synthetic success lands.
    let releaseSave: () => void = () => {};
    const heldSave = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const writes = await fulfillEditorSave(page, {
      match: (payload) => payload.includes('"date_label"'),
      beforeResponse: () => heldSave,
      result: (payload) => {
        const input = firstActionArgument(payload);
        return {
          success: true,
          data: {
            ...input,
            topics: Array.isArray(input.topics) ? input.topics : [],
            published_at: input.published_at ?? new Date().toISOString(),
            pdf_url: input.pdf_url ?? null,
            archive_url: input.archive_url ?? null,
          },
        };
      },
    });

    await actionBar.getByRole('button', { name: 'Add bulletin' }).click();
    await expect(actionBar).toHaveAttribute('data-editor-action-activity', 'saving');
    await expect(actionBar.getByRole('status')).toContainText('Saving bulletin…');
    const submitting = actionBar.locator('button[type="submit"]');
    await expect(submitting).toBeDisabled();
    await expect(submitting).toContainText('Saving…');
    await expect(submitting.locator('.animate-spin')).toHaveCount(1);
    await expect(
      actionBar.getByRole('button', { name: 'Undo last bulletin change' })
    ).toBeDisabled();
    releaseSave();

    await expect(dialog).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByText('Bulletin added').first()).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain(title);
    expect(writes[0]).toContain('Edited from the shared workspace.');
  });

  test('newsletter editor opens its full issue in the shared block editor', async ({ page }) => {
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const issue = dialog.getByRole('list', { name: 'Full issue content blocks' });
    await expect(issue).toBeVisible();
    await expect(issue).toHaveAttribute('aria-describedby', 'civic-news-body-help');
    await expect(dialog).toContainText('Same block editor as pages and news posts');

    // The bulletin body has the shared slash menu and definition labels too,
    // not a reduced newsletter-only editor.
    const first = issue.locator('li[data-block-type="paragraph"]').first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('/');
    const menu = page.getByRole('dialog', { name: 'Insert block' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('listbox', { name: 'Block types' })).toContainText('Table');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // The bulletin gets the same row starter and shared row studio. The row
    // dialog portals above the bulletin dialog instead of clipping inside its
    // transformed panel, and Escape closes only the row layer.
    const starter = dialog.getByRole('button', { name: 'Two-Column Row', exact: true });
    await starter.click();
    const rowDialog = page.getByRole('dialog', { name: 'Edit row' });
    await expect(rowDialog).toBeVisible();
    const rowCanvas = rowDialog.getByTestId('row-editor-canvas');
    await expect(rowCanvas.getByTestId('row-column-0')).toBeVisible();
    await expect(rowCanvas.getByTestId('row-column-1')).toBeVisible();
    await expect(rowCanvas.getByTestId('row-column-2')).toHaveCount(0);

    const backdrop = page.locator('.admin-row-editor-overlay');
    await expect(backdrop).toBeVisible();
    const backdropBox = await backdrop.boundingBox();
    const layout = await page.evaluate(() => ({
      width: document.body.getBoundingClientRect().width,
      height: window.innerHeight,
    }));
    expect(backdropBox?.x).toBe(0);
    expect(backdropBox?.y).toBe(0);
    expect(backdropBox?.width).toBeGreaterThanOrEqual(layout.width - 1);
    expect(backdropBox?.height).toBeGreaterThanOrEqual(layout.height - 1);

    await rowCanvas.getByRole('button', { name: 'Add column' }).click();
    await expect(rowCanvas.getByTestId('row-column-2')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(rowDialog).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(issue.locator('[data-block-type="row"]').last()).toContainText('Row · 3 columns');

    // A destructive confirmation owns Escape too: it cancels the confirmation,
    // while the bulletin stays open and never shows the discard prompt.
    await first.hover();
    await first.getByRole('button', { name: 'Delete block' }).click();
    await expect(first.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(first.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alertdialog')).toHaveCount(0);
  });

  test('newsletter rich editor keeps emoji undo/redo and recovers a draft after reload', async ({
    page,
  }) => {
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    const issue = dialog.getByRole('list', { name: 'Full issue content blocks' });
    const first = issue.locator('li[data-block-type="paragraph"]').first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('Join us');
    await page.waitForTimeout(300);

    // The shared picker inserts at the remembered caret.
    await first.getByRole('button', { name: 'Insert emoji' }).click();
    const picker = page.getByRole('dialog', { name: 'Emoji picker' });
    await expect(picker).toBeVisible();
    const emojiSearch = picker.getByLabel('Search emoji');
    await expect(emojiSearch).toBeFocused();
    await emojiSearch.fill('grinning face');
    await picker.getByRole('button', { name: 'grinning face emoji', exact: true }).click();
    await expect(picker).toHaveCount(0);
    await expect(editable).toContainText('Join us😀');
    await expect(editable).toBeFocused();
    await page.waitForTimeout(250);

    // Keyboard undo removes only the programmatic emoji insertion, and the
    // shared toolbar inherits the same history from Editor.HistoryProvider.
    await page.keyboard.press('Control+z');
    await expect(editable).not.toContainText('😀');
    await expect(editable).toContainText('Join us');
    await first.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(editable).toContainText('Join us😀');
    await first.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(editable).not.toContainText('😀');
    await page.keyboard.press('Control+Shift+z');
    await expect(editable).toContainText('Join us😀');

    // Title edits join the same history and the undo/redo shortcuts address
    // the bulletin rather than a native field history.
    const title = dialog.locator('#civic-news-title');
    await title.fill('Recovered bulletin');
    await title.press('Control+z');
    await expect(title).toHaveValue('');
    await title.press('Control+Shift+z');
    await expect(title).toHaveValue('Recovered bulletin');
    await expect(editable).toContainText('Join us😀');

    // Wait until the local recovery copy holds the final title and body before
    // reloading; the first write happens earlier, while the draft is still open.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('ifo:content-draft:newsletter:new');
          if (!raw) return false;
          const snapshot = (JSON.parse(raw) as { snapshot?: string }).snapshot ?? '';
          return snapshot.includes('Recovered bulletin') && snapshot.includes('Join us😀');
        })
      )
      .toBe(true);

    // Accept the beforeunload prompt so the reload really discards memory but
    // keeps the browser-local recovery copy.
    page.once('dialog', (confirmation) => void confirmation.accept());
    await page.reload({ waitUntil: 'domcontentloaded' });

    await page.getByRole('button', { name: /new bulletin/i }).click();
    const reopened = page.getByRole('dialog');
    const notice = reopened.getByTestId('draft-recovery-notice');
    await expect(notice).toBeVisible();
    // Offered, never applied automatically.
    await expect(reopened.locator('#civic-news-title')).toHaveValue('');
    const reopenedEditable = reopened
      .getByRole('list', { name: 'Full issue content blocks' })
      .locator('li[data-block-type="paragraph"]')
      .first()
      .locator('[contenteditable="true"]');
    await expect(reopenedEditable).not.toContainText('Join us');

    await notice.getByRole('button', { name: 'Restore them' }).click();
    await expect(notice).toHaveCount(0);
    await expect(reopened.locator('#civic-news-title')).toHaveValue('Recovered bulletin');
    await expect(reopenedEditable).toContainText('Join us😀');

    // Explicitly discarding the restored draft clears the browser copy, so the
    // next open does not offer it again.
    await reopened.getByRole('button', { name: 'Cancel', exact: true }).click();
    const prompt = reopened.getByRole('alertdialog');
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(reopened).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => window.localStorage.getItem('ifo:content-draft:newsletter:new'))
      )
      .toBeNull();

    await page.getByRole('button', { name: /new bulletin/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByTestId('draft-recovery-notice')).toHaveCount(0);
  });

  test('bulletin Issue preview uses the public reader plate and typography', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    const blocks = dialog.getByRole('list', { name: 'Full issue content blocks' });
    const firstBlock = blocks.locator('li[data-block-type="paragraph"]').first();
    const editable = firstBlock.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });
    await editable.click();
    await page.keyboard.type('This month');
    await page.waitForTimeout(250);

    // Turn the paragraph into the body heading the public reader styles with
    // Fraunces. The preview reads the live draft, so no row is written.
    await firstBlock.getByRole('button', { name: 'Text', exact: true }).click();
    await page
      .getByRole('button', { name: /^Heading/ })
      .first()
      .click();
    await page.waitForTimeout(500);

    const topicInput = dialog.getByLabel('Add a topic');
    await topicInput.fill('Election Defense');
    await topicInput.press('Enter');

    await dialog.getByTestId('newsletter-preview-issue').click();
    const issueRoot = dialog.getByTestId('newsletter-issue-preview');
    const panel = dialog.getByTestId('newsletter-issue-body');
    await expect(panel).toBeVisible();

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 1440 ? 950 : 844 });
      await page.waitForTimeout(200);
      const measured = await panel.evaluate((element) => {
        const panelStyle = getComputedStyle(element);
        const label = element.querySelector('.civic-section-index');
        const sectionHeading = element.querySelector('h2');
        const bodyHeading = element.querySelector('.site-copy h2');
        if (!label || !sectionHeading || !bodyHeading) {
          throw new Error('the preview did not render a body heading');
        }
        return {
          background: panelStyle.backgroundColor,
          radius: panelStyle.borderRadius,
          border: panelStyle.borderTopWidth,
          shadow: panelStyle.boxShadow,
          labelFontSize: getComputedStyle(label).fontSize,
          labelWeight: getComputedStyle(label).fontWeight,
          labelTransform: getComputedStyle(label).textTransform,
          sectionFamily: getComputedStyle(sectionHeading).fontFamily,
          bodyFamily: getComputedStyle(bodyHeading).fontFamily,
        };
      });

      expect(measured.background).toBe('rgb(251, 248, 240)');
      expect(measured.radius).toBe('2px');
      expect(measured.border).toBe('1px');
      expect(measured.shadow).toBe('none');
      expect(measured.labelFontSize).toBe('11px');
      expect(measured.labelWeight).toBe('700');
      expect(measured.labelTransform).toBe('uppercase');
      // The body heading must use the same public display face as the section
      // heading. Before the panel carried `.civic-page`, this was Outfit here
      // and Fraunces on the public page.
      expect(measured.bodyFamily).toBe(measured.sectionFamily);
      expect(measured.bodyFamily.toLowerCase()).toContain('fraunces');

      const dateLabel = issueRoot.locator('.civic-section-index').first();
      const topic = issueRoot.getByText('Election Defense', { exact: true }).first();
      const dateMetrics = await dateLabel.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          textTransform: style.textTransform,
        };
      });
      const topicMetrics = await topic.evaluate((element) => {
        const style = getComputedStyle(element);
        return { fontSize: style.fontSize, fontWeight: style.fontWeight };
      });
      expect(dateMetrics).toEqual({
        fontSize: '11px',
        fontWeight: '700',
        textTransform: 'uppercase',
      });
      expect(topicMetrics).toEqual({ fontSize: '10px', fontWeight: '600' });
    }
  });

  test('a link can be added, edited, removed and inserted at a collapsed caret', async ({
    page,
  }) => {
    await page.goto('/admin/content/new');
    const blocks = page
      .getByRole('list', { name: 'Page content blocks' })
      .locator('li[data-block-type="paragraph"]');
    const first = blocks.first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });

    await editable.click();
    await page.keyboard.type('Read about voting');
    // Let BlockEditor's input debounce fold the typed HTML into the model
    // before the link operation writes the same block.
    await page.waitForTimeout(250);

    await selectBlockText(page, 0, 'voting');
    await first.getByRole('button', { name: 'Insert link' }).click();
    const input = first.locator('input[aria-label="Link URL"]');
    await expect(input).toBeVisible();
    await input.fill('/events');
    await first.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(first.locator('a[href="/events"]')).toHaveText('voting');
    await expect(input).toHaveCount(0);

    // Re-opening the editor over the anchor must prefill its href and update
    // that anchor, not nest a second one. The active link toggle says Edit link.
    await selectBlockText(page, 0, 'voting');
    await first.getByRole('button', { name: 'Edit link' }).click();
    await expect(input).toHaveValue('/events');
    await input.fill('/news');
    await first.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(first.locator('a')).toHaveCount(1);
    await expect(first.locator('a')).toHaveAttribute('href', '/news');

    await selectBlockText(page, 0, 'voting');
    await first.getByRole('button', { name: 'Edit link' }).click();
    await first.getByRole('button', { name: 'Remove link' }).click();
    await expect(first.locator('a')).toHaveCount(0);
    await expect(first).toContainText('Read about voting');

    // Ctrl+K with no selection inserts the URL as the link's text.
    await editable.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Control+K');
    await expect(input).toBeVisible();
    await input.fill('/calendar');
    await first.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(first.locator('a[href="/calendar"]')).toHaveText('/calendar');
  });

  test('the block editor inserts an emoji at the caret from the shared picker', async ({
    page,
  }) => {
    await page.goto('/admin/content/new?type=post');
    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const first = blocks.locator('li[data-block-type="paragraph"]').first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });

    await editable.click();
    await page.keyboard.type('Join us');
    await page.waitForTimeout(250);

    await first.getByRole('button', { name: 'Insert emoji' }).click();
    const picker = page.getByRole('dialog', { name: 'Emoji picker' });
    await expect(picker).toBeVisible();
    await picker.getByLabel('Search emoji').fill('grinning face');
    await picker.getByRole('button', { name: 'grinning face emoji', exact: true }).click();
    await expect(picker).toHaveCount(0);

    // The emoji lands at the remembered caret, not appended by the picker.
    await expect(editable).toContainText('Join us😀');
    await expect(editable).toBeFocused();
  });

  test('a paste inside a heading link keeps one block and no nested anchor', async ({ page }) => {
    await page.goto('/admin/content/new?type=post');
    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const first = blocks.locator('li[data-block-type="paragraph"]').first();
    const paragraph = first.locator('[contenteditable="true"]');
    await expect(paragraph).toBeVisible({ timeout: 20_000 });

    await paragraph.click();
    await page.keyboard.type('Read events now');
    await page.waitForTimeout(250);

    // A heading is one inline run, which is the shape this paste must keep.
    await first.getByRole('button', { name: 'Text', exact: true }).click();
    await page
      .getByRole('button', { name: /^Heading/ })
      .first()
      .click();
    await page.waitForTimeout(250);

    const heading = blocks.locator('li[data-block-type="heading"]').first();
    const editable = heading.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible();

    await selectEditableText(editable, 'events');
    await heading.getByRole('button', { name: 'Insert link' }).click();
    const input = heading.locator('input[aria-label="Link URL"]');
    await input.fill('/guide');
    await heading.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(editable.locator('a[href="/guide"]')).toHaveText('events');
    await page.waitForTimeout(250);

    // The selection is inside the heading's link. The browser event has to
    // reduce the pasted links to words rather than nest them.
    await selectEditableText(editable, 'events');
    const multiBlockHtml =
      '<h2 style="font-size:40px" class="leak" onclick="steal()">Heading <b>bold</b></h2>' +
      '<p>Visit <span style="color:red">styled</span> ' +
      '<a href="https://indivisible.org/events">trusted</a> ' +
      '<a href="https://example.org/x">outside</a> ' +
      '<a href="javascript:alert(1)">bad</a></p>' +
      '<ul><li>One</li><li>Two</li></ul>' +
      '<script>alert(1)</script>';
    const prevented = await pasteClipboard(
      editable,
      multiBlockHtml,
      'Heading bold Visit styled trusted outside bad One Two'
    );
    expect(prevented).toBe(true);
    await page.waitForTimeout(400);

    // One heading block, one anchor, one inline HTML string.
    await expect(blocks.locator('li[data-block-type="heading"]')).toHaveCount(1);
    await expect(editable).toHaveCount(1);
    await expect(editable.locator('a')).toHaveCount(1);
    await expect(editable.locator('a a')).toHaveCount(0);
    await expect(editable.locator('a')).toHaveAttribute('href', '/guide');
    // The run landed inside the link that was already there, not beside it.
    await expect(editable.locator('a[href="/guide"]')).toContainText('Heading');

    const html = await editable.evaluate((element) => element.innerHTML);
    expect(html).toContain('Heading <strong>bold</strong>');
    expect(html).toContain('Visit styled trusted outside bad');
    expect(html).toContain('One<br><br>Two');
    expect(html).not.toContain('indivisible.org');
    expect(html).not.toContain('example.org');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('style=');
    expect(html).not.toContain('class="leak"');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onclick=');
    expect(await editable.locator('p, ul, li, script, style').count()).toBe(0);

    // The same paste at the end of the heading is outside the link, so the
    // trusted destination survives and the other two do not.
    await placeCaretAtEnd(editable);
    expect(
      await pasteClipboard(
        editable,
        multiBlockHtml,
        'Heading bold Visit styled trusted outside bad One Two'
      )
    ).toBe(true);
    await page.waitForTimeout(400);

    await expect(blocks.locator('li[data-block-type="heading"]')).toHaveCount(1);
    await expect(editable.locator('a')).toHaveCount(2);
    await expect(editable.locator('a a')).toHaveCount(0);
    await expect(editable.locator('a[href="https://indivisible.org/events"]')).toHaveText(
      'trusted'
    );

    const htmlAfter = await editable.evaluate((element) => element.innerHTML);
    expect(htmlAfter).toContain('<a href="https://indivisible.org/events">trusted</a>');
    // This exact tail is unique to the second paste: the words of the two
    // dropped destinations survive around the trusted one.
    expect(htmlAfter).toContain('trusted</a> outside bad<br><br>One<br><br>Two');
    expect(htmlAfter).not.toContain('example.org');
    expect(htmlAfter).not.toContain('javascript:');
    expect(htmlAfter).not.toContain('style=');
    expect(htmlAfter).not.toContain('class="leak"');
    expect(htmlAfter).not.toContain('<script');
    expect(htmlAfter).not.toContain('onclick=');
    expect(await editable.locator('p, ul, li, script, style').count()).toBe(0);
  });

  test('a Markdown paste becomes blocks and keeps its inline marks', async ({ page }) => {
    await page.goto('/admin/content/new?type=post');
    const blocks = page.getByRole('list', { name: 'Blog / news post content blocks' });
    const paragraph = blocks
      .locator('li[data-block-type="paragraph"] [contenteditable="true"]')
      .first();
    await expect(paragraph).toBeVisible({ timeout: 20_000 });
    await paragraph.click();

    // A Markdown source writes only the plain-text form of the clipboard. The
    // shared parser has to read structure from those characters alone.
    const markdown = [
      '# Page title',
      '',
      'Read **bold**, *italic*, `code`, [news](/news) and [other](https://example.org/x).',
      '',
      '### Section',
      '',
      '- One',
      '- Two',
      '',
      '> Quoted',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '---',
    ].join('\n');

    expect(await pasteClipboard(paragraph, '', markdown)).toBe(true);

    // The paste is one structural change, so the block list re-renders whole.
    const headings = blocks.locator('li[data-block-type="heading"]');
    await expect(headings).toHaveCount(2);
    await expect(headings.nth(0)).toContainText('Page title');
    await expect(headings.nth(1)).toContainText('Section');

    const list = blocks.locator('li[data-block-type="bulletList"]');
    await expect(list).toHaveCount(1);
    await expect(list.locator('ul li')).toHaveCount(2);
    await expect(list.locator('ul li').nth(1)).toHaveText('Two');

    await expect(blocks.locator('li[data-block-type="quote"]')).toContainText('Quoted');
    // A code block is a plain-text textarea, not a rich-text run.
    await expect(blocks.locator('li[data-block-type="code"] textarea')).toHaveValue('const x = 1;');
    await expect(blocks.locator('li[data-block-type="divider"]')).toHaveCount(1);

    // The inline marks, and the one destination the rule keeps. The untrusted
    // link keeps its words and loses its anchor.
    const copy = blocks.locator('li[data-block-type="paragraph"]').first();
    await expect(copy.locator('strong')).toHaveText('bold');
    await expect(copy.locator('em')).toHaveText('italic');
    await expect(copy.locator('code')).toHaveText('code');
    await expect(copy.locator('a')).toHaveCount(1);
    await expect(copy.locator('a')).toHaveAttribute('href', '/news');
    await expect(copy).toContainText('and other.');
    await expect(copy.locator('a[href*="example.org"]')).toHaveCount(0);

    // Nothing was written: the document is still a new, unsaved post.
    await expect(page).toHaveURL(/\/admin\/content\/new/);
  });

  test('a list renders its items, splits at the caret and edits the selected item', async ({
    page,
  }) => {
    await page.goto('/admin/content/new');
    const blocks = page.getByRole('list', { name: 'Page content blocks' });
    const firstParagraph = blocks.locator('li[data-block-type="paragraph"]').first();
    const paragraph = firstParagraph.locator('[contenteditable="true"]');
    await expect(paragraph).toBeVisible({ timeout: 20_000 });

    await paragraph.click();
    await page.keyboard.type('Vote');
    await page.waitForTimeout(250);

    await firstParagraph.getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByRole('button', { name: /Bulleted list/ }).click();

    const list = blocks.locator('li[data-block-type="bulletList"]');
    const items = list.locator('.cw-list > li[contenteditable="true"]');
    await expect(list).toBeVisible();
    await expect(items).toHaveCount(1);
    // The paragraph's words moved into the first item rather than being lost.
    await expect(items.first()).toHaveText('Vote');

    await items.first().click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.type('Organize');
    await page.waitForTimeout(250);

    // Enter split this item instead of appending a third item at the end.
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toHaveText('Vote');
    await expect(items.nth(1)).toHaveText('Organize');

    await selectListItemText(page, 1, 'Organize');
    await list.getByRole('button', { name: 'Insert link' }).click();
    const input = list.locator('input[aria-label="Link URL"]');
    await input.fill('/events');
    await list.getByRole('button', { name: 'Apply', exact: true }).click();

    await expect(items.nth(1).locator('a[href="/events"]')).toHaveText('Organize');
    await expect(items.nth(0)).toHaveText('Vote');
  });

  test('an in-page target and a cross-block selection are refused with a visible reason', async ({
    page,
  }) => {
    await page.goto('/admin/content/new');
    const blockList = page.getByRole('list', { name: 'Page content blocks' });
    const blocks = blockList.locator('li[data-block-type="paragraph"]');
    const first = blocks.first();
    const editable = first.locator('[contenteditable="true"]');
    await expect(editable).toBeVisible({ timeout: 20_000 });

    await editable.click();
    await page.keyboard.type('Read events now');
    await page.waitForTimeout(250);

    // A named anchor can arrive in authored HTML; this is the same HTML a paste
    // would produce. The editor's own input handler folds it into the block
    // model, so the refusal is the component's, not a test-only branch.
    await editable.evaluate((element) => {
      element.innerHTML = 'Read <a href="/a" id="section">events</a> now';
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    });
    await page.waitForTimeout(250);

    await selectAcrossBlockText(page, 0, 'Read ', 'events');
    await first.getByRole('button', { name: 'Insert link' }).click();
    const input = first.locator('input[aria-label="Link URL"]');
    await expect(input).toBeVisible();
    await input.fill('/new');
    await first.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(first.getByRole('alert')).toContainText(/in-page anchor/i);
    await expect(first.locator('a')).toHaveAttribute('href', '/a');
    await expect(input).toBeVisible();

    // Focus is on Apply after the refusal, so Escape would land there rather
    // than on the link field. Close the popover the way the pointer would.
    await first.getByRole('button', { name: 'Close link editor' }).click();
    await expect(input).toHaveCount(0);

    // Two real blocks: Enter in the first creates the second, the same path an
    // author uses. Then a range that crosses the block boundary is refused by
    // the block that owns the link button, not silently appended there.
    await editable.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Beta');
    await page.waitForTimeout(250);
    await expect(blocks).toHaveCount(2);

    await selectAcrossBlocks(page);
    // The range really must start and end in different blocks; otherwise the
    // refusal assertion below could pass for an unrelated selection.
    const crossesBlocks = await page.evaluate(() => {
      const range = window.getSelection()?.getRangeAt(0);
      const editors = [
        ...document.querySelectorAll<HTMLElement>(
          'li[data-block-type="paragraph"] [contenteditable="true"]'
        ),
      ];
      return Boolean(
        range &&
          editors[0]?.contains(range.startContainer) &&
          editors[1]?.contains(range.endContainer)
      );
    });
    expect(crossesBlocks).toBe(true);
    const second = blocks.nth(1);
    // Rebuilding the range programmatically leaves focus outside both blocks,
    // so deliver the Ctrl+K keydown to the block that owns it. Focusing the
    // editable first would collapse the cross-block range.
    await second.locator('[contenteditable="true"]').dispatchEvent('keydown', {
      key: 'k',
      code: 'KeyK',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    await expect(second.getByRole('status')).toContainText(
      'Place the cursor in this block to add a link.'
    );
    await expect(second.locator('input[aria-label="Link URL"]')).toHaveCount(0);
    await expect(blockList.locator('a')).toHaveCount(1);

    // The notice is a live status, and focusing the block clears it.
    await second.locator('[contenteditable="true"]').click();
    await expect(second.getByRole('status')).toHaveText('');
  });

  test('admin CRM page has no serious axe violations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/admin/crm', { waitUntil: 'load' });
    // Prove the scan is on the admin surface before measuring it. `/login` is
    // in the public a11y sweep and has no serious violations, so an AAL1 or
    // expired session would otherwise produce a green scan of the login page
    // and an `AGENTS.md` claim about `/admin/crm` coverage that nothing tested.
    //
    // The heading, not `body.toContainText`: `/login` ships
    // `"admin.crm.title":"Constituent directory"` in its RSC flight payload, so
    // a body text match passes there too. The rendered `h1` is on the admin page
    // only.
    await expect(page).toHaveURL(/\/admin\/crm/);
    await expect(page.getByRole('heading', { name: /constituent directory/i })).toBeVisible();
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = results.violations
      .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
      .map((v) => ({
        id: v.id,
        help: v.help,
        nodes: v.nodes.map((node) => ({
          target: node.target,
          html: node.html,
          failureSummary: node.failureSummary,
        })),
      }));
    // Zero is the assertion. The node detail is here so a finding names the
    // element and the measured foreground/background, rather than only the
    // axe rule that caught it.
    expect(serious).toEqual([]);
  });
});

test.describe('unauthenticated redirects', () => {
  /**
   * These assertions need no seeded account — they create their own context
   * with no cookies — so a green run proved nothing when they sat inside the
   * `test.skip`-gated suite that requires `E2E_ADMIN_*` to be set.
   */
  test('an unauthenticated context still redirects', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/admin/crm');
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });
});
