import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/** A 1×1 PNG. The bytes are decoded with a Web API, not `Buffer`. */
const SEED_PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  ),
  (char) => char.charCodeAt(0)
);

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
  // A path, not a Buffer payload: Playwright's FilePayload type wants a Node
  // Buffer, and this repository does not use Buffer. The temp file is removed
  // as soon as the browser has copied it into the input.
  const seedPath = join(
    tmpdir(),
    `e2e-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`
  );
  await Bun.write(seedPath, SEED_PNG_BYTES);
  try {
    await area.locator('input[type="file"]').setInputFiles(seedPath);
  } finally {
    await rm(seedPath, { force: true });
  }
  const urlInput = page.getByLabel('Featured image URL');
  await expect(urlInput).toHaveValue(/\/media\/content\//, { timeout: 30_000 });
  const assetUrl = await urlInput.inputValue();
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
    const saves: string[] = [];
    await fakeVisualEditWrites(page, saves);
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

    // Save the block and read the serializer's own output, not just the
    // preview: the reader page gets an <img> with this src and this pair.
    await studio.getByRole('button', { name: 'Save Block' }).click();
    await expect
      .poll(() => saves.some((body) => body.includes(assetName)), { timeout: 20_000 })
      .toBe(true);
    const savedBody = saves.find((body) => body.includes(assetName));
    if (!savedBody) throw new Error('No autosave body carried the picked image');
    const savedImage = await page.evaluate(
      ({ html, name }) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const img = [...doc.querySelectorAll('img')].find((element) =>
          element.getAttribute('src')?.includes(name)
        );
        return img
          ? {
              src: img.getAttribute('src'),
              width: img.getAttribute('width'),
              height: img.getAttribute('height'),
            }
          : null;
      },
      { html: savedBody, name: assetName }
    );
    expect(savedImage?.src).toContain(assetName);
    expect(savedImage?.width).toMatch(/^[1-9]\d*$/);
    expect(savedImage?.height).toMatch(/^[1-9]\d*$/);
  });

  test('a pick that lands after switching blocks leaves both blocks alone', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fakeVisualEditWrites(page);
    /*
     * The probe uses `new window.Image()` and the library thumbnail is already
     * in the renderer's memory cache, where CDP cache shaping does not reach.
     * Wrap that constructor so its load handler is delivered after the switch;
     * test A proves the undelayed probe, and this test controls only timing.
     */
    await page.addInitScript(() => {
      const NativeImage = window.Image;
      const nativeSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      const state = window as Window & { __probeLoadsDelivered?: number };
      state.__probeLoadsDelivered = 0;
      function DelayedImage() {
        const image = new NativeImage();
        let loadHandler: (() => void) | null = null;
        Object.defineProperty(image, 'onload', {
          configurable: true,
          get: () => loadHandler,
          set: (handler: (() => void) | null) => {
            loadHandler = handler;
          },
        });
        Object.defineProperty(image, 'src', {
          configurable: true,
          get: () => image.getAttribute('src') ?? '',
          set: (value: string) => {
            nativeSrc?.set?.call(image, value);
            image.addEventListener(
              'load',
              () => {
                window.setTimeout(() => {
                  loadHandler?.call(image);
                  state.__probeLoadsDelivered = (state.__probeLoadsDelivered ?? 0) + 1;
                }, 2_500);
              },
              { once: true }
            );
          },
        });
        return image;
      }
      DelayedImage.prototype = NativeImage.prototype;
      window.Image = DelayedImage as unknown as typeof Image;
    });
    await page.goto('/?visual-edit=1');

    // The same insertion flow as the passing pick test: the studio starts on
    // the newly inserted image with an empty URL.
    const imageStudio = await openImageStudio(page);
    const imageUrl = imageStudio.getByLabel('Image URL');
    const previewImage = imageStudio.getByTestId('composer-preview-image');
    const urlBefore = await imageUrl.inputValue();
    const previewBefore =
      (await previewImage.count()) > 0 ? await previewImage.getAttribute('src') : null;

    await imageStudio.getByTestId('block-image-library').click();
    const dialog = await mediaDialog(page);
    await searchSeededAsset(dialog);
    await dialog.getByRole('button', { name: 'Select', exact: true }).first().click();
    await expect(dialog).toHaveCount(0);

    // The measurement is still in flight: the block still shows what it had.
    await expect(imageUrl).toHaveValue(urlBefore);
    if (previewBefore) {
      await expect(previewImage).toHaveAttribute('src', previewBefore);
    } else {
      await expect(previewImage).toHaveCount(0);
    }

    // Step to the neighbouring block while the pick is still being measured.
    await imageStudio.getByRole('button', { name: 'Previous block' }).click();
    const studio = page.locator('#sidebar-tab-composer');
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

    // Let the delayed measurement settle. It must not write anywhere.
    await page.waitForFunction(
      () =>
        ((window as Window & { __probeLoadsDelivered?: number }).__probeLoadsDelivered ?? 0) > 0,
      undefined,
      { timeout: 10_000 }
    );
    await expect
      .poll(async () => ((await header.textContent()) ?? '').trim().toLowerCase())
      .toBe(headerBefore);
    if (textBefore !== null) {
      await expect(studio.locator('[contenteditable="true"]').first()).toHaveText(textBefore);
    }
    await expect(studio.getByText(assetName, { exact: false })).toHaveCount(0);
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
