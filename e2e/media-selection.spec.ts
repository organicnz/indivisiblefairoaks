import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';
import { ADMIN_STORAGE_STATE } from './helpers/admin-auth';
import { GRANT_MARKER, MFA_ENROLLMENT_MARKER } from './helpers/e2e-seeds';

/**
 * The media-selection path, driven through the real surfaces.
 *
 * The unit suite proves the guards with a stubbed probe and a mocked modal.
 * This spec proves the same transaction where it can actually fail: a real
 * upload seeds the shared storage folder, the real listing is read through a
 * server action, the real composer and admin field open the real modal, and
 * the browser's own image decode measures the chosen URL. Nothing here stubs
 * the probe or the listing.
 *
 * Seeding writes one small PNG through `uploadContentImage`, the same action
 * the inline field uses. The document writes are intercepted: the composer's
 * autosave endpoint is fulfilled in the browser, so the shared home row and
 * the new-page draft stay untouched.
 */

const SEED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

let assetUrl = '';
let assetName = '';
let seedContext: BrowserContext | null = null;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A new page starts empty, so this also exercises the empty-state trigger. */
async function seedAsset(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  await page.goto('/admin/content/new');
  const area = page.locator('section[aria-label="Featured image upload area"]');
  await expect(area).toBeVisible({ timeout: 20_000 });
  await area.locator('input[type="file"]').setInputFiles({
    name: `e2e-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`,
    mimeType: 'image/png',
    buffer: SEED_PNG,
  });
  const urlInput = page.getByLabel('Featured image URL');
  await expect(urlInput).toHaveValue(/\/media\/content\//, { timeout: 30_000 });
  assetUrl = await urlInput.inputValue();
  const filename = assetUrl.split('/').pop();
  if (!filename) throw new Error(`Seeded asset URL has no filename: ${assetUrl}`);
  assetName = decodeURIComponent(filename);
  await page.close();
}

/**
 * Keep the composer's autosave off the shared project's home row, and keep the
 * bodies so a test can prove what would have been written.
 */
async function fakeVisualEditWrites(page: Page, saves: string[] = []): Promise<void> {
  await page.route('**/api/visual-edit/content', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const payload = route.request().postDataJSON() as { body?: string };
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
}

async function mediaDialog(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog', { name: 'Supabase S3 Media Library' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText('Loading assets from Supabase S3...')).toHaveCount(0, {
    timeout: 30_000,
  });
  return dialog;
}

/** Filter to the seeded asset so the pick cannot land on someone else's file. */
async function searchSeededAsset(dialog: Locator): Promise<void> {
  await dialog.getByPlaceholder('Filter files...').fill(assetName);
  await expect(dialog.getByText(assetName, { exact: true })).toBeVisible({ timeout: 30_000 });
}

/** Insert an image from the real element library and return its studio. */
async function openImageStudio(page: Page): Promise<Locator> {
  const sidebar = page.getByTestId('visual-edit-overlay');
  await expect(sidebar).toBeVisible({ timeout: 20_000 });
  await sidebar.getByRole('tab', { name: 'Blocks' }).click();
  await expect(sidebar.locator('button[aria-label^="Visual Composer for "]').first()).toBeEnabled({
    timeout: 30_000,
  });
  await sidebar.getByRole('tab', { name: 'Library' }).click();
  const library = page.locator('#sidebar-tab-library');
  await library.getByRole('button', { name: /Supabase S3 Image/ }).click();
  const studio = page.locator('#sidebar-tab-composer');
  await expect(studio.getByLabel('Image URL')).toBeVisible({ timeout: 20_000 });
  return studio;
}

test.describe('media selection in the browser', () => {
  test.use({ storageState: ADMIN_STORAGE_STATE });

  test.beforeAll(async ({ browser }) => {
    test.skip(
      (await Bun.file(GRANT_MARKER).exists()) || (await Bun.file(MFA_ENROLLMENT_MARKER).exists()),
      'seeded e2e-admin is incomplete — see the setup project output'
    );
    const baseURL = test.info().project.use.baseURL;
    if (!baseURL) throw new Error('The media-selection spec needs the configured baseURL');
    seedContext = await browser.newContext({ baseURL, storageState: ADMIN_STORAGE_STATE });
    await seedAsset(seedContext);
  });

  test.afterAll(async () => {
    if (!seedContext || !assetName) return;
    const page = await seedContext.newPage();
    try {
      // Remove the seed through the same modal a person uses. A leftover asset
      // would make the next run's filter ambiguous and clutter the bucket.
      await page.goto('/admin/content/new');
      const area = page.locator('section[aria-label="Featured image upload area"]');
      await expect(area).toBeVisible({ timeout: 20_000 });
      await area.getByTestId('block-image-library').click();
      const dialog = await mediaDialog(page);
      await searchSeededAsset(dialog);
      const card = dialog.locator('div.group').filter({ hasText: assetName }).first();
      await card.getByRole('button', { name: 'Delete Asset' }).click();
      await card.getByRole('button', { name: 'Delete Asset', exact: true }).click();
      await expect(dialog.getByText(assetName, { exact: true })).toHaveCount(0, {
        timeout: 30_000,
      });
    } finally {
      await seedContext.close();
      seedContext = null;
    }
  });

  test('the composer library pick writes the chosen src and its measured size', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fakeVisualEditWrites(page);
    await page.goto('/?visual-edit=1');
    const studio = await openImageStudio(page);

    await studio.getByTestId('block-image-library').click();
    const dialog = await mediaDialog(page);
    await searchSeededAsset(dialog);
    await dialog.getByRole('button', { name: 'Select', exact: true }).first().click();
    await expect(dialog).toHaveCount(0);

    // The listing carries no dimensions, so this pair is what the real
    // browser probe measured from the storage URL — not a catalogue value.
    const image = studio.getByTestId('composer-preview-image');
    await expect(image).toHaveAttribute('src', new RegExp(escapeRegExp(assetName)), {
      timeout: 30_000,
    });
    await expect(image).toHaveAttribute('width', /^[1-9]\d*$/);
    await expect(image).toHaveAttribute('height', /^[1-9]\d*$/);
    await expect(image).toHaveAttribute('alt', '');
  });

  test('a pick that lands after switching blocks leaves both blocks alone', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'CDP network shaping is Chromium-only');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const saves: string[] = [];
    await fakeVisualEditWrites(page, saves);
    await page.goto('/?visual-edit=1');
    const studio = await openImageStudio(page);

    // The inserted image is last, so the block before it is a known neighbour.
    // Capture that neighbour's header and, when it is rich text, its words.
    await studio.getByRole('button', { name: 'Previous block' }).click();
    const header = studio
      .locator('p')
      .filter({ hasText: /^Block #\d+ · / })
      .first();
    await expect(header).toBeVisible({ timeout: 20_000 });
    // The type word is styled `capitalize`; compare the text case-insensitively
    // so a rendered-vs-content capitalization difference is not the assertion.
    const headerBefore = ((await header.textContent()) ?? '').trim().toLowerCase();
    const editor = studio.locator('[contenteditable="true"]').first();
    const textBefore =
      (await editor.count()) > 0 ? ((await editor.textContent()) ?? '').trim() : null;

    // Step forward to the image block again.
    await studio.getByRole('button', { name: 'Next block' }).click();
    await expect(studio.getByLabel('Image URL')).toBeVisible();

    await studio.getByTestId('block-image-library').click();
    const dialog = await mediaDialog(page);
    await searchSeededAsset(dialog);

    /*
     * The card's thumbnail is already in the browser's image cache, so the
     * probe would otherwise resolve before a click could switch blocks. Cache
     * disabled plus a 3 s latency puts the measurement on the network for long
     * enough to make the switch deterministic; the app is unchanged.
     */
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 3_000,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });

    await dialog.getByRole('button', { name: 'Select', exact: true }).first().click();
    await expect(dialog).toHaveCount(0);

    // Switch to the neighbour while the picked asset is still being measured.
    await studio.getByRole('button', { name: 'Previous block' }).click();
    const discard = page.getByRole('button', { name: 'Discard', exact: true });
    if (await discard.isVisible()) await discard.click();
    await expect
      .poll(async () => ((await header.textContent()) ?? '').trim().toLowerCase())
      .toBe(headerBefore);

    // Let the delayed measurement settle. It must not write anywhere.
    await page.waitForTimeout(3_800);
    await expect
      .poll(async () => ((await header.textContent()) ?? '').trim().toLowerCase())
      .toBe(headerBefore);
    if (textBefore !== null) {
      await expect(studio.locator('[contenteditable="true"]').first()).toHaveText(textBefore);
    }
    await expect(studio.getByText(assetName, { exact: false })).toHaveCount(0);

    // No autosave body mentions the asset either: the dropped pick never reached
    // the document, not just the block that happens to be on screen.
    for (const body of saves) expect(body).not.toContain(assetName);

    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  });

  test('the inline field keeps focus on its URL input after a library pick', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/admin/content/new');
    const area = page.locator('section[aria-label="Featured image upload area"]');
    await expect(area).toBeVisible({ timeout: 20_000 });

    await area.getByTestId('block-image-library').click();
    const dialog = await mediaDialog(page);
    await searchSeededAsset(dialog);
    await dialog.getByRole('button', { name: 'Select', exact: true }).first().click();
    await expect(dialog).toHaveCount(0);

    const urlInput = page.getByLabel('Featured image URL');
    await expect(urlInput).toHaveValue(new RegExp(escapeRegExp(assetName)), { timeout: 30_000 });
    // The empty-state trigger unmounted under the click; focus must land on the
    // field, not on <body>.
    await expect(urlInput).toBeFocused();
  });
});
