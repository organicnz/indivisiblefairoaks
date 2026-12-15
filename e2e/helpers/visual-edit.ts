import type { Page } from '@playwright/test';

/**
 * Keep a visual-editor browser test read-only.
 *
 * A dirty visual-editor document autosaves after 2.5 s, and the composer's
 * draft dirties it as soon as copy changes. Server actions are the only other
 * write path the browser has, and Next marks them with a `next-action` header.
 * Aborting those keeps the draft local; the composer specs capture their own
 * autosave JSON and fulfil it instead of writing a row.
 *
 * Register this before `captureVisualEditSaves`: Playwright runs the newest
 * route first, and the capture route's `fallback()` needs this handler behind
 * it for every other request.
 */
export async function blockVisualEditorServerActions(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.method() === 'POST' && request.headers()['next-action']) {
      return route.abort();
    }
    return route.continue();
  });
}

/**
 * Capture the composer's autosave body instead of writing the shared row.
 *
 * Staging and production share one Supabase project, so the write tests are
 * opt-in. The visual-editor specs do not need a database write to prove the
 * serializer: they read the real saved document, intercept this endpoint, and
 * parse the body the app would have stored. Pass an array to keep the bodies
 * for assertions; the helper returns that same array.
 */
export async function captureVisualEditSaves(page: Page, saves: string[] = []): Promise<string[]> {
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
  return saves;
}
