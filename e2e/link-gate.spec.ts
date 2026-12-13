import { expect, type Page, test } from '@playwright/test';
import { VISUAL_EDIT_STORAGE_KEY } from '../src/lib/visual-edit-mode';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { pasteClipboard } from './helpers/clipboard';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

/**
 * The internal-link banner, through the real editors.
 *
 * The unit suites prove each gate against a mocked check. This spec proves the
 * part a mock cannot: the bulletin modal, the content editor and the in-page
 * visual editor mount the shared banner, call the real `checkContentLinks`
 * server action with the real body, and name the destination the reader would
 * land on. It also proves the one escape hatch runs the write the author asked
 * for.
 *
 * The bulletin half writes nothing: the gated save stops before the row exists,
 * and the dialog is never confirmed. The page half needs a saved row for the
 * banner (an unsaved document has no live URL to protect), so it is opt-in with
 * `E2E_ALLOW_DB_WRITES=1` and deletes the page it creates. Staging and
 * production share one Supabase project; that switch is the repository's rule
 * for a test that writes there, not a convenience.
 */

const DEAD_PATH = '/e2e-link-gate-missing-page';
const TITLE = `E2E link gate ${Date.now().toString(36)}`;
const BODY_HTML = `<p>Read <a href="${DEAD_PATH}">the plan</a>.</p>`;
const BODY_TEXT = 'Read the plan.';

const ALLOW_DB_WRITES = Bun.env.E2E_ALLOW_DB_WRITES === '1';

async function skipWhenAdminIncomplete(): Promise<void> {
  test.skip(
    (await Bun.file(GRANT_MARKER).exists()) || (await Bun.file(MFA_ENROLLMENT_MARKER).exists()),
    'seeded e2e-admin is incomplete — see the setup project output'
  );
}

/** The paragraph editable on a block-document surface. */
function firstParagraph(page: Page, listName: string) {
  return page
    .getByRole('list', { name: listName })
    .locator('li[data-block-type="paragraph"] [contenteditable="true"]')
    .first();
}

/**
 * Reset the persisted visual-edit mode before driving an admin page.
 *
 * The mode is stored in this browser and mirrored from `?visual-edit=1`, and
 * the overlay's fixed right-hand rail covers the admin editor's delete control
 * while it is on. Cleanup therefore resets the two sources the store reads and
 * navigates once to a URL without the flag.
 *
 * It does not click the header's toggle: that control sits under the same rail,
 * so the click is the very interception this avoids. The assertion is on the
 * header's settled `aria-pressed`, not on the overlay's presence — the overlay
 * is lazy-loaded and can mount a moment after a count reads zero, which is why
 * an earlier version passed here and then failed on the admin page.
 */
async function leaveVisualEdit(page: Page): Promise<void> {
  await page.evaluate((key) => localStorage.removeItem(key), VISUAL_EDIT_STORAGE_KEY);
  const url = new URL(page.url());
  url.searchParams.delete('visual-edit');
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('editorial-edit-button')).toHaveAttribute('aria-pressed', 'false');
}

test.describe('the internal-link banner in the browser', () => {
  test.use({ storageState: ADMIN_STORAGE_STATE });

  test.beforeAll(async () => {
    await skipWhenAdminIncomplete();
  });

  test('a bulletin save names a dead link before the issue goes live', async ({ page }) => {
    await page.goto('/admin/news');
    await page.getByRole('button', { name: /new bulletin/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Bulletin title').fill(`Link gate bulletin ${Date.now().toString(36)}`);
    await dialog.getByLabel('Issue / date label').fill('December 2026');
    await dialog
      .getByLabel('Summary / overview')
      .fill('A bulletin used to prove the shared link gate.');

    const issue = firstParagraph(page, 'Full issue content blocks');
    await expect(issue).toBeVisible({ timeout: 20_000 });
    await issue.click();
    expect(await pasteClipboard(issue, BODY_HTML, BODY_TEXT)).toBe(true);
    await expect(issue.locator(`a[href="${DEAD_PATH}"]`)).toHaveText('the plan');
    // The block editor reports its model a moment after the paste. A save that
    // runs before that lands validates the previous (empty) body.
    await expect(dialog.getByText(/[1-9]\d*\/100000 chars/)).toBeVisible({ timeout: 10_000 });

    await dialog.getByRole('button', { name: 'Add bulletin' }).click();

    const banner = dialog.getByTestId('publish-link-warning');
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await expect(banner).toContainText(DEAD_PATH);
    await expect(banner).toContainText('the plan');
    await expect(banner).toContainText('Not saved');
    await expect(banner.getByRole('button', { name: 'Save anyway' })).toBeVisible();
    // Nothing was written: the dialog is still the only copy of the bulletin.
    await expect(page.getByText('Bulletin added')).toHaveCount(0);
  });

  test('the content editor and the overlay name a dead link and publish anyway', async ({
    page,
  }) => {
    test.skip(
      !ALLOW_DB_WRITES,
      'creates a temporary page on the shared content table; set E2E_ALLOW_DB_WRITES=1'
    );
    test.setTimeout(180_000);

    // ── Create a draft page with a dead link ────────────────────────────────
    await page.goto('/admin/content/new');
    await page.locator('#content-title').fill(TITLE);
    const paragraph = page
      .locator('li[data-block-type="paragraph"] [contenteditable="true"]')
      .first();
    await expect(paragraph).toBeVisible({ timeout: 20_000 });
    await paragraph.click();
    expect(await pasteClipboard(paragraph, BODY_HTML, BODY_TEXT)).toBe(true);
    // Same model-sync wait as the bulletin: the save validates `fields.body`,
    // which lags the paste by one editor flush.
    await expect(page.getByText(/[1-9]\d* words/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(/\/admin\/content\/\d+$/, { timeout: 30_000 });
    const id = Number(page.url().split('/').pop());
    expect(id).toBeGreaterThan(0);

    try {
      const slug = await page.getByLabel('URL slug').first().inputValue();

      // ── The content editor's Publish is gated ─────────────────────────────
      await page.getByRole('button', { name: 'Publish', exact: true }).click();
      const editorBanner = page.getByTestId('publish-link-warning');
      await expect(editorBanner).toBeVisible({ timeout: 30_000 });
      await expect(editorBanner).toContainText(DEAD_PATH);
      await expect(editorBanner).toContainText('the plan');
      await expect(editorBanner).toContainText('Not published');
      await editorBanner.getByRole('button', { name: 'Publish anyway' }).click();
      await expect(page.getByRole('button', { name: 'Move to draft' })).toBeVisible({
        timeout: 30_000,
      });

      // ── The overlay's publish toggle is gated by the same rule ────────────
      await page.goto(`/${slug}?visual-edit=1`);
      const overlay = page.getByTestId('visual-edit-overlay');
      await expect(overlay).toBeVisible({ timeout: 30_000 });
      await expect(overlay.getByRole('button', { name: 'Published' })).toBeVisible({
        timeout: 30_000,
      });
      // Taking a page down is never blocked, so the first press writes. The
      // second press would publish the dead link, and that is the gated write.
      await overlay.getByRole('button', { name: 'Published' }).click();
      await expect(overlay.getByRole('button', { name: 'Draft' })).toBeVisible({
        timeout: 30_000,
      });
      await overlay.getByRole('button', { name: 'Draft' }).click();
      const overlayBanner = page.getByTestId('publish-link-warning');
      await expect(overlayBanner).toBeVisible({ timeout: 30_000 });
      await expect(overlayBanner).toContainText(DEAD_PATH);
      await expect(overlayBanner).toContainText('the plan');
      await expect(overlayBanner).toContainText('Not published');
      await overlayBanner.getByRole('button', { name: 'Publish anyway' }).click();
      await expect(overlayBanner).toHaveCount(0);
      await expect(overlay.getByRole('button', { name: 'Published' })).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      /*
       * Reset the mode before the admin page mounts its rail over the delete
       * control. This runs after a failed assertion too: a row that was created
       * must not stay published because the feature check failed first.
       */
      await leaveVisualEdit(page);
      // Remove the temporary page through the admin's own two-step delete. This
      // is strict on purpose: a skipped delete would leave a live E2E page, and
      // a skipped check would report green while it happened.
      await page.goto(`/admin/content/${id}`, {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      });
      const remove = page.getByRole('button', { name: `Delete ${TITLE}` });
      // The editor paints the header a moment after `domcontentloaded`.
      await remove.waitFor({ state: 'visible', timeout: 20_000 });
      await remove.click();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await page.waitForURL(/\/admin\/content(\?|$)/, { timeout: 20_000 });
    }
  });
});
