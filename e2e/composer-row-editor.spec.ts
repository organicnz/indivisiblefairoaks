import { expect, test } from '@playwright/test';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

/**
 * The composer's row surface, clicked rather than modelled.
 *
 * The unit suite proves `moveRowColumn`, `updateRowLeaf` and
 * `rowColumnRemovalTarget` with plain objects. This spec drives the same
 * operations through the rendered controls: insert a row from the command
 * palette, add blocks to a column, move one block, add a third column, move it
 * left, remove it and read the body the autosave would have written.
 *
 * The document read is real. The write is not: staging and production share one
 * Supabase project, so the autosave response is fulfilled in the browser and
 * the captured body is parsed instead of writing the shared home row. That is
 * the same boundary `visual-editor-shell.spec.ts` uses for its composer tests.
 */
test.describe('composer row editor', () => {
  test.use({ storageState: ADMIN_STORAGE_STATE });

  test.beforeEach(async () => {
    test.skip(
      (await Bun.file(GRANT_MARKER).exists()) || (await Bun.file(MFA_ENROLLMENT_MARKER).exists()),
      'seeded e2e-admin is incomplete — see the setup project output'
    );
  });

  test('adds a block, reorders blocks and columns, removes a column and saves the body', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });

    /*
     * Keep the shared home row untouched and hold every autosave payload. The
     * last one is the document after Save Block, which is what a reader would
     * get from the database.
     */
    const saves: string[] = [];
    await page.route('**/api/visual-edit/content', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.fallback();
      const payload = request.postDataJSON() as { body?: string };
      if (payload.body) saves.push(payload.body);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { id: 1, updatedAt: new Date().toISOString() },
        }),
      });
    });

    await page.goto('/?visual-edit=1');
    const sidebar = page.getByTestId('visual-edit-overlay');
    await expect(sidebar).toBeVisible({ timeout: 20_000 });

    // A mutation is refused until the saved document has been read.
    await sidebar.getByRole('tab', { name: 'Blocks' }).click();
    await expect(sidebar.locator('button[aria-label^="Visual Composer for "]').first()).toBeEnabled(
      {
        timeout: 20_000,
      }
    );

    // Insert the row through the command palette, the keyboard Add Block
    // surface, not through a direct component call.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Visual Editor Command Palette' });
    await expect(palette).toBeVisible();
    await palette.getByPlaceholder(/Search blocks/).fill('Row / Columns');
    const addRow = palette.getByRole('button', { name: /Add Row \/ Columns/ });
    await expect(addRow).toBeVisible();
    await addRow.click();
    await expect(palette).toHaveCount(0);

    const studio = page.locator('#sidebar-tab-composer');
    await expect(studio.getByText('Row Layout')).toBeVisible({ timeout: 20_000 });
    const canvas = studio.getByTestId('row-editor-canvas');
    await expect(canvas).toBeVisible();

    // A new row starts with two empty columns.
    await expect(canvas.getByTestId('row-column-0')).toBeVisible();
    await expect(canvas.getByTestId('row-column-1')).toBeVisible();
    await expect(canvas.getByTestId('row-column-2')).toHaveCount(0);

    // Column 1 gets two blocks; the second one moves above the first.
    const firstColumn = canvas.getByTestId('row-column-0');
    const firstColumnSelect = firstColumn.locator('select');
    await firstColumnSelect.selectOption('heading');
    await expect(canvas.getByTestId('row-block-0-0')).toContainText('New Section Heading');
    await firstColumnSelect.selectOption('paragraph');
    await expect(canvas.getByTestId('row-block-0-1')).toContainText('Add section copy here...');

    await canvas
      .getByTestId('row-block-0-1')
      .getByRole('button', { name: /^Move .* up$/ })
      .click();
    await expect(canvas.getByTestId('row-block-0-0')).toContainText('Add section copy here...');
    await expect(canvas.getByTestId('row-block-0-1')).toContainText('New Section Heading');

    // Column 2 gets a list. The row label names the block type, and the saved
    // body below proves its two sample items survived.
    const secondColumn = canvas.getByTestId('row-column-1');
    await secondColumn.locator('select').selectOption('bulletList');
    await expect(canvas.getByTestId('row-block-1-0')).toContainText('Bulleted list');

    // A third column, and its quote, then a real column move. One left move
    // puts the quote before the list, which is the order the body must keep.
    await canvas.getByRole('button', { name: 'Add column' }).click();
    await expect(canvas.getByTestId('row-column-2')).toBeVisible();
    await canvas.getByTestId('row-column-2').locator('select').selectOption('quote');
    await expect(canvas.getByTestId('row-block-2-0')).toContainText('Inspiring constituent quote.');

    await canvas.getByRole('button', { name: 'Move column 3 left' }).click();
    await expect(canvas.getByTestId('row-column-1')).toContainText('Inspiring constituent quote.');
    await expect(canvas.getByTestId('row-column-2')).toContainText('Bulleted list');

    // Remove the quote column. It merges left, so the quote joins the first
    // column's blocks and the list becomes the second column.
    await canvas
      .getByRole('button', {
        name: /^Remove column 2 of 3; its blocks move into the column on its left$/,
      })
      .click();
    await expect(canvas.getByTestId('row-column-2')).toHaveCount(0);
    await expect(canvas.getByTestId('row-block-0-0')).toContainText('Add section copy here...');
    await expect(canvas.getByTestId('row-block-0-1')).toContainText('New Section Heading');
    await expect(canvas.getByTestId('row-block-0-2')).toContainText('Inspiring constituent quote.');
    await expect(canvas.getByTestId('row-block-1-0')).toContainText('Bulleted list');

    // Commit the row. The page autosave then posts the whole document.
    await studio.getByRole('button', { name: 'Save Block' }).click();
    await expect(studio.getByText('Row Layout')).toHaveCount(0);

    await expect
      .poll(
        () =>
          saves.at(-1)?.includes('Inspiring constituent quote.') === true &&
          saves.at(-1)?.includes('Action item 1') === true,
        { timeout: 15_000 }
      )
      .toBe(true);
    const savedBody = saves.at(-1);
    if (!savedBody) throw new Error('No autosave body carried the row');

    const savedRow = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const row = [...doc.querySelectorAll('.cw-row')].find((element) =>
        element.textContent?.includes('Inspiring constituent quote.')
      );
      const columns = row
        ? [...row.children].filter((child) => child.classList.contains('cw-column'))
        : [];
      return {
        rowClass: row?.className ?? null,
        columns: columns.map((column) =>
          [...column.children].map((child) => ({
            tag: child.tagName.toLowerCase(),
            text: child.textContent?.trim() ?? '',
            items: [...child.querySelectorAll(':scope > li')].map(
              (item) => item.textContent?.trim() ?? ''
            ),
          }))
        ),
      };
    }, savedBody);

    expect(savedRow.rowClass).toContain('cw-row--2');
    expect(savedRow.columns.map((column) => column.length)).toEqual([3, 1]);
    expect(savedRow.columns[0].map((block) => block.tag)).toEqual(['p', 'h2', 'blockquote']);
    expect(savedRow.columns[0].map((block) => block.text)).toEqual([
      'Add section copy here...',
      'New Section Heading',
      'Inspiring constituent quote.',
    ]);
    expect(savedRow.columns[1][0].tag).toBe('ul');
    expect(savedRow.columns[1][0].items).toEqual(['Action item 1', 'Action item 2']);
  });
});
